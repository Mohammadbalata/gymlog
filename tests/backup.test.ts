import { beforeEach, describe, expect, it } from 'vitest';
import { GymLogDB } from '../src/db/database';
import { createWorkoutRepository } from '../src/db/workoutRepository';
import { BackupValidationError, createBackupService, parseBackupText, validateBackup } from '../src/db/backupService';
import { createLibraryRepository } from '../src/db/libraryRepository';
import { createTemplateRepository } from '../src/db/templateRepository';

let db: GymLogDB;
let repo: ReturnType<typeof createWorkoutRepository>;
let backup: ReturnType<typeof createBackupService>;
let n = 0;

beforeEach(() => {
  db = new GymLogDB(`test-backup-${n++}`);
  repo = createWorkoutRepository(db);
  backup = createBackupService(db);
});

async function seed() {
  const w = await repo.getOrCreateWorkoutForDate('2026-12-01');
  const e = await repo.addExercise(w.id, 'Bench Press');
  await repo.addSet(e.id, 40, 12);
  await repo.addSet(e.id, 22.5, 10);
  const w2 = await repo.getOrCreateWorkoutForDate('2026-12-03');
  const e2 = await repo.addExercise(w2.id, 'رفعة مميتة');
  await repo.addSet(e2.id, 100, 5);
}

describe('backup', () => {
  it('exports, clears, and restores identical data', async () => {
    await seed();
    const file = await backup.exportBackup();
    expect(file).toMatchObject({ app: 'gymlog', schemaVersion: 2 });
    const text = JSON.stringify(file);

    await backup.clearAllData();
    expect(await db.workouts.count()).toBe(0);

    const result = await backup.importBackup(parseBackupText(text));
    expect(result).toMatchObject({ workoutsAdded: 2, exercisesAdded: 2, setsAdded: 3, skippedExisting: 0 });
    const again = await backup.exportBackup();
    expect(again.workouts).toEqual(file.workouts);
    expect(again.sets.sort((a, b) => a.id.localeCompare(b.id))).toEqual(
      file.sets.sort((a, b) => a.id.localeCompare(b.id)),
    );
  });

  it('re-importing the same backup creates no duplicates', async () => {
    await seed();
    const file = await backup.exportBackup();
    const result = await backup.importBackup(file);
    expect(result).toMatchObject({ workoutsAdded: 0, exercisesAdded: 0, setsAdded: 0, skippedExisting: 7 });
    expect(await db.sets.count()).toBe(3);
  });

  it('merges a backup workout into an existing workout on the same date without overwriting', async () => {
    await seed();
    const file = await backup.exportBackup();
    await backup.clearAllData();
    const today = await repo.getOrCreateWorkoutForDate('2026-12-01');
    const mine = await repo.addExercise(today.id, 'Curl');
    await repo.addSet(mine.id, 10, 10);

    const result = await backup.importBackup(file);
    expect(result).toMatchObject({ workoutsAdded: 1, workoutsMerged: 1 });
    expect(await db.workouts.count()).toBe(2);
    const detail = (await repo.getWorkoutDetail(today.id))!;
    expect(detail.exercises.map((e) => e.name)).toEqual(['Curl', 'Bench Press']);
    expect(detail.exercises[0]!.sets).toHaveLength(1);
  });

  it('rejects malformed files before touching the database', async () => {
    await seed();
    const before = await backup.exportBackup();
    expect(() => parseBackupText('not json')).toThrow(BackupValidationError);
    expect(() => validateBackup({ app: 'other' })).toThrow(BackupValidationError);
    const orphan = structuredClone(before);
    orphan.sets[0]!.exerciseId = 'missing';
    expect(() => validateBackup(orphan)).toThrow(BackupValidationError);
    const badReps = structuredClone(before);
    badReps.sets[0]!.reps = 0;
    expect(() => validateBackup(badReps)).toThrow(BackupValidationError);
    const future = { ...before, schemaVersion: 99 };
    expect(() => validateBackup(future)).toThrow(BackupValidationError);
    expect(await db.sets.count()).toBe(3);
  });

  it('rolls back the whole import if a write fails', async () => {
    await seed();
    const file = await backup.exportBackup();
    await backup.clearAllData();
    // Force a failure mid-transaction: two sets sharing an id slip past bulkAdd only as an error.
    const broken = structuredClone(file);
    broken.sets[1]!.id = broken.sets[0]!.id;
    await expect(backup.importBackup(broken)).rejects.toThrow();
    expect(await db.workouts.count()).toBe(0);
    expect(await db.exercises.count()).toBe(0);
  });

  it('round-trips library, templates, schedule and linked history', async () => {
    const lib = createLibraryRepository(db);
    const tpl = createTemplateRepository(db);
    const bench = await lib.create('Bench Press', 'PUSH');
    const row = await lib.create('Seated Cable Row', 'PULL');
    const push = await tpl.create('PUSH A', 'PUSH');
    await tpl.addExercise(push.id, bench.id);
    const pull = await tpl.create('PULL A', 'PULL');
    await tpl.addExercise(pull.id, row.id);
    const { workout } = await repo.startWorkout('2026-12-05', push.id);
    const entry = (await repo.getWorkoutDetail(workout.id))!.exercises[0]!;
    await repo.addSet(entry.id, 52.5, 8);
    await repo.completeWorkout(workout.id);
    await lib.remove(bench.id); // history must still carry its id and name

    const file = await backup.exportBackup();
    expect(file.libraryExercises).toHaveLength(1);
    expect(file.templates).toHaveLength(2);
    expect(file.templateExercises).toHaveLength(1);
    expect(file.schedule).toHaveLength(7);

    await backup.clearAllData();
    expect(await db.templates.count()).toBe(0);
    expect(await db.schedule.count()).toBe(7);

    const result = await backup.importBackup(parseBackupText(JSON.stringify(file)));
    expect(result).toMatchObject({ libraryAdded: 1, templatesAdded: 2, scheduleDaysApplied: 4, workoutsAdded: 1, setsAdded: 1 });
    const again = await backup.exportBackup();
    const byKey = <T,>(xs: T[], k: (x: T) => string | number) => [...xs].sort((a, b) => String(k(a)).localeCompare(String(k(b))));
    expect(byKey(again.schedule, (d) => d.weekday)).toEqual(byKey(file.schedule, (d) => d.weekday));
    expect(again.workouts).toEqual(file.workouts);
    expect(again.exercises).toEqual(file.exercises);
    const prev = await repo.getPreviousPerformance({ libraryExerciseId: bench.id, name: 'Bench Press' }, '2026-12-09');
    expect(prev?.sets[0]).toMatchObject({ weight: 52.5, reps: 8 });
  });

  it('imports a version 1 file, filling in the new fields', async () => {
    const v1 = {
      app: 'gymlog',
      schemaVersion: 1,
      exportedAt: '2026-11-02T10:00:00.000Z',
      workouts: [{ id: 'w1', date: '2026-11-01', createdAt: 1, updatedAt: 2 }],
      exercises: [{ id: 'e1', workoutId: 'w1', name: 'Squat', order: 1, createdAt: 1 }],
      sets: [{ id: 's1', exerciseId: 'e1', weight: 100, reps: 5, setNumber: 1, createdAt: 1 }],
    };
    const parsed = parseBackupText(JSON.stringify(v1));
    expect(parsed.templates).toEqual([]);
    const result = await backup.importBackup(parsed);
    expect(result).toMatchObject({ workoutsAdded: 1, exercisesAdded: 1, setsAdded: 1 });
    expect(await db.workouts.get('w1')).toMatchObject({ status: 'completed', completedAt: 2, templateId: null });
    expect(await db.exercises.get('e1')).toMatchObject({ libraryExerciseId: null });
    expect(await db.sets.get('s1')).toMatchObject({ updatedAt: 1 });
  });

  it('never overwrites: same-name library exercises merge, assigned days and existing templates are kept', async () => {
    const lib = createLibraryRepository(db);
    const tpl = createTemplateRepository(db);
    const bench = await lib.create('Bench Press', 'PUSH');
    const t = await tpl.create('PUSH A', 'PUSH');
    await tpl.addExercise(t.id, bench.id);
    const file = await backup.exportBackup();

    // Another device: same exercise name with a different id, its own PUSH template on Saturday.
    await backup.clearAllData();
    const mine = await lib.create('bench press', 'PUSH');
    const myT = await tpl.create('My Push', 'PUSH');

    const result = await backup.importBackup(file);
    expect(result).toMatchObject({ libraryAdded: 0, templatesAdded: 1, scheduleDaysApplied: 0 });
    expect(await db.libraryExercises.count()).toBe(1);
    const imported = (await tpl.getDetail(t.id))!;
    expect(imported.items[0]!.item.exerciseId).toBe(mine.id); // remapped to the existing exercise
    expect((await tpl.getSchedule()).find((d) => d.weekday === 6)?.templateId).toBe(myT.id);
  });

  it('rejects broken template references', async () => {
    const lib = createLibraryRepository(db);
    const tpl = createTemplateRepository(db);
    const t = await tpl.create('PUSH A', 'PUSH');
    await tpl.addExercise(t.id, (await lib.create('Dips', 'PUSH')).id);
    const file = await backup.exportBackup();
    const bad = structuredClone(file);
    bad.templateExercises[0]!.exerciseId = 'missing';
    expect(() => validateBackup(bad)).toThrow(BackupValidationError);
    const badDay = structuredClone(file);
    badDay.schedule[0]!.templateId = 'missing';
    expect(() => validateBackup(badDay)).toThrow(BackupValidationError);
    const badCat = structuredClone(file);
    (badCat.templates[0] as { category: string }).category = 'ARMS';
    expect(() => validateBackup(badCat)).toThrow(BackupValidationError);
  });
});

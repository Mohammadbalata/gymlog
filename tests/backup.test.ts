import { beforeEach, describe, expect, it } from 'vitest';
import { GymLogDB } from '../src/db/database';
import { createWorkoutRepository } from '../src/db/workoutRepository';
import { BackupValidationError, createBackupService, parseBackupText, validateBackup } from '../src/db/backupService';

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
    expect(file).toMatchObject({ app: 'gymlog', schemaVersion: 1 });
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
});

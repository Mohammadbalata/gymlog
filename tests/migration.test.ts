import Dexie from 'dexie';
import { describe, expect, it } from 'vitest';
import { GymLogDB, SCHEMA_V1 } from '../src/db/database';
import { createWorkoutRepository } from '../src/db/workoutRepository';
import { createLibraryRepository } from '../src/db/libraryRepository';
import { createTemplateRepository } from '../src/db/templateRepository';
import { todayKey } from '../src/utils/date';

let n = 0;

/** Builds a database exactly as GymLog v1 wrote it, then closes it. */
async function seedV1(name: string) {
  const v1 = new Dexie(name);
  v1.version(1).stores(SCHEMA_V1);
  await v1.open();
  const t = Date.UTC(2026, 10, 1);
  await v1.table('workouts').bulkAdd([
    { id: 'w-old', date: '2026-11-01', createdAt: t, updatedAt: t + 1000 },
    { id: 'w-today', date: todayKey(), createdAt: t, updatedAt: t },
  ]);
  await v1.table('exercises').bulkAdd([
    { id: 'e1', workoutId: 'w-old', name: 'Bench Press', order: 1, createdAt: t },
    { id: 'e2', workoutId: 'w-old', name: 'سكوات', order: 2, createdAt: t },
  ]);
  await v1.table('sets').bulkAdd([
    { id: 's1', exerciseId: 'e1', weight: 40, reps: 12, setNumber: 1, createdAt: t },
    { id: 's2', exerciseId: 'e1', weight: 45, reps: 10, setNumber: 2, createdAt: t },
    { id: 's3', exerciseId: 'e2', weight: 60, reps: 5, setNumber: 1, createdAt: t },
  ]);
  v1.close();
}

describe('v1 → v2 migration', () => {
  it('keeps every v1 record and adds the new fields', async () => {
    const name = `test-migrate-${n++}`;
    await seedV1(name);
    const db = new GymLogDB(name);
    await db.open();

    expect(db.verno).toBe(2);
    expect(await db.workouts.count()).toBe(2);
    expect(await db.exercises.count()).toBe(2);
    expect(await db.sets.count()).toBe(3);

    const old = (await db.workouts.get('w-old'))!;
    expect(old).toMatchObject({
      date: '2026-11-01',
      status: 'completed',
      startedAt: old.createdAt,
      completedAt: old.updatedAt,
      templateId: null,
      templateNameSnapshot: null,
      categorySnapshot: null,
    });
    expect((await db.workouts.get('w-today'))!.status).toBe('in_progress');
    expect((await db.exercises.get('e1'))).toMatchObject({ name: 'Bench Press', libraryExerciseId: null });
    expect((await db.sets.get('s2'))).toMatchObject({ weight: 45, reps: 10, updatedAt: (await db.sets.get('s2'))!.createdAt });

    // The weekly PPL plan is seeded once, with no templates yet.
    const schedule = await createTemplateRepository(db).getSchedule();
    expect(schedule.map((d) => [d.weekday, d.plan, d.templateId])).toEqual([
      [6, 'PUSH', null],
      [0, 'PULL', null],
      [1, 'LEGS', null],
      [2, 'REST', null],
      [3, 'PUSH', null],
      [4, 'PULL', null],
      [5, 'REST', null],
    ]);
    db.close();
  });

  it('legacy history shows as previous performance for a new library exercise with the same name', async () => {
    const name = `test-migrate-${n++}`;
    await seedV1(name);
    const db = new GymLogDB(name);
    const repo = createWorkoutRepository(db);
    const bench = await createLibraryRepository(db).create('bench press', 'PUSH');
    const prev = await repo.getPreviousPerformance({ libraryExerciseId: bench.id, name: bench.name }, todayKey());
    expect(prev?.workoutId).toBe('w-old');
    expect(prev?.sets.map((s) => [s.weight, s.reps])).toEqual([
      [40, 12],
      [45, 10],
    ]);
    db.close();
  });

  it('a fresh install gets the default schedule', async () => {
    const db = new GymLogDB(`test-migrate-${n++}`);
    expect(await db.schedule.count()).toBe(7);
    expect((await db.schedule.get(2))?.plan).toBe('REST');
    db.close();
  });
});

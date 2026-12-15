import { beforeEach, describe, expect, it } from 'vitest';
import { GymLogDB } from '../src/db/database';
import { createWorkoutRepository, ValidationError } from '../src/db/workoutRepository';

let db: GymLogDB;
let repo: ReturnType<typeof createWorkoutRepository>;
let n = 0;

beforeEach(() => {
  db = new GymLogDB(`test-repo-${n++}`);
  repo = createWorkoutRepository(db);
});

describe('workouts', () => {
  it('creates one workout per date, even with concurrent calls', async () => {
    const [a, b] = await Promise.all([
      repo.getOrCreateWorkoutForDate('2026-12-06'),
      repo.getOrCreateWorkoutForDate('2026-12-06'),
    ]);
    expect(a.id).toBe(b.id);
    expect(await db.workouts.count()).toBe(1);
  });

  it('rejects invalid dates and date clashes', async () => {
    await expect(repo.getOrCreateWorkoutForDate('2026-02-30')).rejects.toBeInstanceOf(ValidationError);
    const a = await repo.getOrCreateWorkoutForDate('2026-12-01');
    await repo.getOrCreateWorkoutForDate('2026-12-02');
    await expect(repo.changeWorkoutDate(a.id, '2026-12-02')).rejects.toBeInstanceOf(ValidationError);
    await repo.changeWorkoutDate(a.id, '2026-11-30');
    expect((await repo.getWorkout(a.id))?.date).toBe('2026-11-30');
  });

  it('lists summaries newest first with counts', async () => {
    const w1 = await repo.getOrCreateWorkoutForDate('2026-12-01');
    const w2 = await repo.getOrCreateWorkoutForDate('2026-12-03');
    const e1 = await repo.addExercise(w1.id, 'Bench Press');
    await repo.addExercise(w1.id, 'سكوات');
    await repo.addSet(e1.id, 40, 12);
    await repo.addSet(e1.id, 45, 10);
    const list = await repo.listWorkoutSummaries();
    expect(list.map((s) => s.workout.id)).toEqual([w2.id, w1.id]);
    expect(list[1]).toMatchObject({ exerciseCount: 2, setCount: 2 });
    expect(list[0]).toMatchObject({ exerciseCount: 0, setCount: 0 });
  });

  it('deletes a workout with all its exercises and sets', async () => {
    const w = await repo.getOrCreateWorkoutForDate('2026-12-01');
    const keep = await repo.getOrCreateWorkoutForDate('2026-12-02');
    const e = await repo.addExercise(w.id, 'Row');
    await repo.addSet(e.id, 50, 8);
    const k = await repo.addExercise(keep.id, 'Curl');
    await repo.addSet(k.id, 10, 10);
    await repo.deleteWorkout(w.id);
    expect(await db.workouts.count()).toBe(1);
    expect(await db.exercises.count()).toBe(1);
    expect(await db.sets.count()).toBe(1);
  });
});

describe('exercises and sets', () => {
  it('reorders a session\'s exercises and ignores invalid orders', async () => {
    const w = await repo.getOrCreateWorkoutForDate('2026-12-06');
    const a = await repo.addExercise(w.id, 'A');
    const b = await repo.addExercise(w.id, 'B');
    const c = await repo.addExercise(w.id, 'C');
    const order = async () => (await repo.getWorkoutDetail(w.id))!.exercises.map((e) => e.name);

    await repo.reorderExercises(w.id, [c.id, a.id, b.id]);
    expect(await order()).toEqual(['C', 'A', 'B']);
    await repo.reorderExercises(w.id, [a.id, b.id]);
    await repo.reorderExercises(w.id, [a.id, b.id, 'other']);
    expect(await order()).toEqual(['C', 'A', 'B']);
    // New exercises still go to the end
    await repo.addExercise(w.id, 'D');
    expect(await order()).toEqual(['C', 'A', 'B', 'D']);
  });

  it('runs the full workout flow: add, edit, delete, renumber', async () => {
    const w = await repo.getOrCreateWorkoutForDate('2026-12-06');
    const bench = await repo.addExercise(w.id, '  Bench   Press ');
    const squat = await repo.addExercise(w.id, 'سكوات');
    expect(bench.name).toBe('Bench Press');
    expect(squat.order).toBeGreaterThan(bench.order);

    const s1 = await repo.addSet(bench.id, 40, 12);
    const s2 = await repo.addSet(bench.id, 45, 10);
    const s3 = await repo.addSet(bench.id, 50, 8);
    await repo.updateSet(s2.id, { weight: 47.5, reps: 9 });
    await repo.deleteSet(s1.id);

    let detail = (await repo.getWorkoutDetail(w.id))!;
    expect(detail.exercises.map((e) => e.name)).toEqual(['Bench Press', 'سكوات']);
    expect(detail.exercises[0]!.sets.map((s) => [s.setNumber, s.weight, s.reps, s.id])).toEqual([
      [1, 47.5, 9, s2.id],
      [2, 50, 8, s3.id],
    ]);

    await repo.renameExercise(squat.id, 'Squat');
    await repo.deleteExercise(bench.id);
    detail = (await repo.getWorkoutDetail(w.id))!;
    expect(detail.exercises.map((e) => e.name)).toEqual(['Squat']);
    expect(await db.sets.count()).toBe(0);
  });

  it('validates names, weights and reps', async () => {
    const w = await repo.getOrCreateWorkoutForDate('2026-12-06');
    await expect(repo.addExercise(w.id, '   ')).rejects.toBeInstanceOf(ValidationError);
    const e = await repo.addExercise(w.id, 'Press');
    await expect(repo.renameExercise(e.id, '')).rejects.toBeInstanceOf(ValidationError);
    await expect(repo.addSet(e.id, -1, 5)).rejects.toBeInstanceOf(ValidationError);
    await expect(repo.addSet(e.id, 10, 0)).rejects.toBeInstanceOf(ValidationError);
    await expect(repo.addSet(e.id, 10, 2.5)).rejects.toBeInstanceOf(ValidationError);
    const s = await repo.addSet(e.id, 12.5, 10);
    await expect(repo.updateSet(s.id, { weight: Number.NaN })).rejects.toBeInstanceOf(ValidationError);
    expect((await db.sets.get(s.id))?.weight).toBe(12.5);
  });

  it('finds previous performance for the same free-text exercise name (case-insensitive)', async () => {
    const old = await repo.getOrCreateWorkoutForDate('2026-12-01');
    const e = await repo.addExercise(old.id, 'Bench Press');
    await repo.addSet(e.id, 40, 12);
    const ref = { libraryExerciseId: null, name: 'bench press' };
    expect(await repo.getPreviousPerformance(ref, '2026-12-06')).toBeNull(); // not completed yet
    await repo.completeWorkout(old.id);
    const prev = await repo.getPreviousPerformance(ref, '2026-12-06');
    expect(prev?.date).toBe('2026-12-01');
    expect(prev?.sets[0]).toMatchObject({ weight: 40, reps: 12 });
    expect(await repo.getPreviousPerformance(ref, '2026-12-01')).toBeNull();
    expect(await repo.getExerciseNameSuggestions()).toEqual(['Bench Press']);
  });
});

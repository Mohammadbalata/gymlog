import { beforeEach, describe, expect, it } from 'vitest';
import { GymLogDB } from '../src/db/database';
import { createWorkoutRepository, ValidationError } from '../src/db/workoutRepository';
import { createLibraryRepository } from '../src/db/libraryRepository';
import { createTemplateRepository } from '../src/db/templateRepository';
import { resolveDay } from '../src/domain/schedule';

let db: GymLogDB;
let repo: ReturnType<typeof createWorkoutRepository>;
let lib: ReturnType<typeof createLibraryRepository>;
let tpl: ReturnType<typeof createTemplateRepository>;
let n = 0;

beforeEach(() => {
  db = new GymLogDB(`test-ppl-${n++}`);
  repo = createWorkoutRepository(db);
  lib = createLibraryRepository(db);
  tpl = createTemplateRepository(db);
});

const SAT = 6;
const SUN = 0;
const MON = 1;
const TUE = 2;
const WED = 3;

async function pushTemplate(name = 'PUSH A') {
  const bench = await lib.create('Bench Press', 'PUSH');
  const incline = await lib.create('Incline Dumbbell Press', 'PUSH');
  const lateral = await lib.create('رفرفة جانبي', 'PUSH');
  const t = await tpl.create(name, 'PUSH');
  for (const e of [bench, incline, lateral]) await tpl.addExercise(t.id, e.id);
  return { t, bench, incline, lateral };
}

async function resolve(weekday: number) {
  return resolveDay(weekday, await tpl.getSchedule(), await tpl.list());
}

describe('exercise library', () => {
  it('creates PUSH, PULL and LEGS exercises, edits and rejects duplicates', async () => {
    const push = await lib.create('  Bench   Press ', 'PUSH');
    await lib.create('سحب أمامي', 'PULL');
    await lib.create('Squat', 'LEGS');
    expect(push.name).toBe('Bench Press');
    expect((await lib.list()).map((e) => e.category).sort()).toEqual(['LEGS', 'PULL', 'PUSH']);

    await expect(lib.create('bench press', 'PULL')).rejects.toBeInstanceOf(ValidationError);
    await expect(lib.create('', 'PUSH')).rejects.toBeInstanceOf(ValidationError);
    await expect(lib.create('X', 'CHEST' as never)).rejects.toBeInstanceOf(ValidationError);

    await lib.update(push.id, 'Flat Bench', 'PUSH');
    await lib.update(push.id, 'Flat Bench', 'PULL');
    expect(await lib.get(push.id)).toMatchObject({ name: 'Flat Bench', category: 'PULL' });
  });

  it('deleting a library exercise keeps workout history and removes it from templates', async () => {
    const { t, bench } = await pushTemplate();
    const { workout } = await repo.startWorkout('2026-12-05', t.id);
    const entry = (await repo.getWorkoutDetail(workout.id))!.exercises[0]!;
    await repo.addSet(entry.id, 50, 8);
    await repo.completeWorkout(workout.id);

    expect(await lib.usage(bench.id)).toEqual({ templates: 1, sessions: 1 });
    await lib.remove(bench.id);

    expect(await lib.get(bench.id)).toBeUndefined();
    expect((await tpl.getDetail(t.id))!.items.map((i) => i.exercise?.name)).toEqual(['Incline Dumbbell Press', 'رفرفة جانبي']);
    const hist = (await repo.getWorkoutDetail(workout.id))!;
    expect(hist.exercises[0]).toMatchObject({ name: 'Bench Press', libraryExerciseId: bench.id });
    expect(hist.exercises[0]!.sets[0]).toMatchObject({ weight: 50, reps: 8 });
    // History is still reachable as previous performance by its stable id.
    const prev = await repo.getPreviousPerformance({ libraryExerciseId: bench.id, name: 'Bench Press' }, '2026-12-09');
    expect(prev?.sets[0]).toMatchObject({ weight: 50, reps: 8 });
  });
});

describe('templates', () => {
  it('creates, reorders, removes and duplicates', async () => {
    const { t } = await pushTemplate();
    const names = async (id: string) => (await tpl.getDetail(id))!.items.map((i) => i.exercise!.name);
    expect(await names(t.id)).toEqual(['Bench Press', 'Incline Dumbbell Press', 'رفرفة جانبي']);

    let items = (await tpl.getDetail(t.id))!.items;
    await tpl.moveItem(items[2]!.item.id, -1);
    await tpl.moveItem(items[0]!.item.id, -1); // already first: no-op
    expect(await names(t.id)).toEqual(['Bench Press', 'رفرفة جانبي', 'Incline Dumbbell Press']);

    items = (await tpl.getDetail(t.id))!.items;
    const ids = items.map((i) => i.item.id);
    await tpl.reorderItems(t.id, [ids[2]!, ids[0]!, ids[1]!]);
    expect(await names(t.id)).toEqual(['Incline Dumbbell Press', 'Bench Press', 'رفرفة جانبي']);
    await tpl.reorderItems(t.id, [ids[0]!, ids[1]!]); // incomplete list: ignored
    await tpl.reorderItems(t.id, [ids[0]!, ids[0]!, ids[1]!]); // duplicates: ignored
    expect(await names(t.id)).toEqual(['Incline Dumbbell Press', 'Bench Press', 'رفرفة جانبي']);
    await tpl.reorderItems(t.id, ids);
    expect((await tpl.getDetail(t.id))!.items.map((i) => i.item.order)).toEqual([1, 2, 3]);

    items = (await tpl.getDetail(t.id))!.items;
    await tpl.removeItem(items[0]!.item.id);
    expect(await names(t.id)).toEqual(['رفرفة جانبي', 'Incline Dumbbell Press']);
    expect((await tpl.getDetail(t.id))!.items.map((i) => i.item.order)).toEqual([1, 2]);

    const copy = await tpl.duplicate(t.id);
    expect(copy.name).toBe('PUSH A (نسخة)');
    expect(copy.category).toBe('PUSH');
    expect(await names(copy.id)).toEqual(['رفرفة جانبي', 'Incline Dumbbell Press']);
    // Editing the copy leaves the original alone.
    await tpl.removeItem((await tpl.getDetail(copy.id))!.items[0]!.item.id);
    expect(await names(t.id)).toHaveLength(2);
  });

  it('the same exercise can be in several templates', async () => {
    const { t, bench } = await pushTemplate();
    const b = await tpl.create('PUSH B', 'PUSH');
    await tpl.addExercise(b.id, bench.id);
    expect(await lib.usage(bench.id)).toEqual({ templates: 2, sessions: 0 });
    expect((await tpl.getDetail(t.id))!.items).toHaveLength(3);
  });

  it('deleting a template keeps the day category and session snapshots', async () => {
    const { t } = await pushTemplate();
    const { workout } = await repo.startWorkout('2026-12-05', t.id);
    await tpl.remove(t.id);
    expect((await tpl.getSchedule()).find((d) => d.weekday === SAT)).toMatchObject({ plan: 'PUSH', templateId: null });
    expect(await repo.getWorkout(workout.id)).toMatchObject({ templateId: t.id, templateNameSnapshot: 'PUSH A', categorySnapshot: 'PUSH' });
    expect((await repo.getWorkoutDetail(workout.id))!.exercises).toHaveLength(3);
  });
});

describe('weekly schedule', () => {
  it('suggests by weekday; the first template of a category covers all its days', async () => {
    expect(await resolve(SAT)).toMatchObject({ plan: 'PUSH', template: null });
    expect(await resolve(TUE)).toMatchObject({ plan: 'REST', template: null });

    const { t } = await pushTemplate();
    const pull = await tpl.create('PULL', 'PULL');
    const legs = await tpl.create('LEGS', 'LEGS');
    expect((await resolve(SAT)).template?.id).toBe(t.id);
    expect((await resolve(WED)).template?.id).toBe(t.id);
    expect((await resolve(SUN)).template?.id).toBe(pull.id);
    expect((await resolve(4)).template?.id).toBe(pull.id);
    expect((await resolve(MON)).template?.id).toBe(legs.id);
    expect(await resolve(TUE)).toMatchObject({ plan: 'REST', template: null });
    expect(await resolve(5)).toMatchObject({ plan: 'REST', template: null });
  });

  it('assigns different templates to Saturday and Wednesday independently', async () => {
    const { t: a } = await pushTemplate('PUSH A');
    const b = await tpl.create('PUSH B', 'PUSH'); // days already taken by A: none auto-assigned
    expect((await resolve(WED)).template?.id).toBe(a.id);

    await tpl.setDay(WED, 'PUSH', b.id);
    expect((await resolve(SAT)).template?.id).toBe(a.id);
    expect((await resolve(WED)).template?.id).toBe(b.id);

    // Assign one template to several days, and back to rest.
    await tpl.setTemplateDays(b.id, [WED, TUE]);
    expect((await resolve(TUE)).template?.id).toBe(b.id);
    await tpl.setTemplateDays(b.id, [WED]);
    expect((await resolve(TUE)).plan).toBe('REST');

    await tpl.setDay(SAT, 'REST', null);
    expect(await resolve(SAT)).toMatchObject({ plan: 'REST', template: null });
  });

  it('changing a template category moves its days with it', async () => {
    const t = await tpl.create('Upper', 'PUSH');
    await tpl.setCategory(t.id, 'PULL');
    expect((await tpl.getSchedule()).find((d) => d.weekday === SAT)).toMatchObject({ plan: 'PULL', templateId: t.id });
  });
});

describe('template sessions', () => {
  it('starts from a template snapshot, resumes instead of duplicating, and is immune to template edits', async () => {
    const { t, bench } = await pushTemplate();
    const first = await repo.startWorkout('2026-12-05', t.id);
    expect(first.resumed).toBe(false);
    expect(first.workout).toMatchObject({ status: 'in_progress', templateNameSnapshot: 'PUSH A', categorySnapshot: 'PUSH' });

    const again = await repo.startWorkout('2026-12-05', null);
    expect(again).toMatchObject({ resumed: true, workout: { id: first.workout.id } });
    expect(await db.workouts.count()).toBe(1);

    const detail = (await repo.getWorkoutDetail(first.workout.id))!;
    expect(detail.exercises.map((e) => e.name)).toEqual(['Bench Press', 'Incline Dumbbell Press', 'رفرفة جانبي']);
    expect(detail.exercises.every((e) => e.sets.length === 0)).toBe(true);

    // Later template + library edits do not reach the session.
    await tpl.rename(t.id, 'PUSH Heavy');
    await lib.update(bench.id, 'Barbell Bench', 'PUSH');
    await tpl.removeItem((await tpl.getDetail(t.id))!.items[1]!.item.id);
    const after = (await repo.getWorkoutDetail(first.workout.id))!;
    expect(after.workout.templateNameSnapshot).toBe('PUSH A');
    expect(after.exercises.map((e) => e.name)).toEqual(['Bench Press', 'Incline Dumbbell Press', 'رفرفة جانبي']);
  });

  it('flexible sets: add, remove, decimal weights; complete and reopen', async () => {
    const { t } = await pushTemplate();
    const { workout } = await repo.startWorkout('2026-12-05', t.id);
    const ex = (await repo.getWorkoutDetail(workout.id))!.exercises[0]!;
    const s1 = await repo.addSet(ex.id, 40, 12);
    await repo.addSet(ex.id, 42.5, 10);
    await repo.addSet(ex.id, 45, 8);
    await repo.addSet(ex.id, 47.5, 6);
    await repo.deleteSet(s1.id);
    const sets = (await repo.getWorkoutDetail(workout.id))!.exercises[0]!.sets;
    expect(sets.map((s) => [s.setNumber, s.weight, s.reps])).toEqual([
      [1, 42.5, 10],
      [2, 45, 8],
      [3, 47.5, 6],
    ]);

    await repo.completeWorkout(workout.id);
    expect(await repo.getWorkout(workout.id)).toMatchObject({ status: 'completed' });
    expect(await repo.listInProgress()).toHaveLength(0);
    await repo.reopenWorkout(workout.id);
    expect(await repo.getWorkout(workout.id)).toMatchObject({ status: 'in_progress', completedAt: null });
  });

  it('switches template only while no set is recorded', async () => {
    const { t } = await pushTemplate();
    const pull = await tpl.create('PULL', 'PULL');
    await tpl.addExercise(pull.id, (await lib.create('Lat Pulldown', 'PULL')).id);
    const { workout } = await repo.startWorkout('2026-12-05', t.id);

    await repo.applyTemplate(workout.id, pull.id);
    let detail = (await repo.getWorkoutDetail(workout.id))!;
    expect(detail.workout).toMatchObject({ templateId: pull.id, categorySnapshot: 'PULL' });
    expect(detail.exercises.map((e) => e.name)).toEqual(['Lat Pulldown']);

    await repo.addSet(detail.exercises[0]!.id, 50, 10);
    await expect(repo.applyTemplate(workout.id, t.id)).rejects.toBeInstanceOf(ValidationError);
    detail = (await repo.getWorkoutDetail(workout.id))!;
    expect(detail.exercises[0]!.sets).toHaveLength(1);
  });
});

describe('previous performance', () => {
  async function logBench(date: string, templateId: string, sets: [number, number][], complete = true) {
    const { workout } = await repo.startWorkout(date, templateId);
    const ex = (await repo.getWorkoutDetail(workout.id))!.exercises.find((e) => e.name === 'Bench Press')!;
    for (const [w, r] of sets) await repo.addSet(ex.id, w, r);
    if (complete) await repo.completeWorkout(workout.id);
    return workout;
  }

  it('shows the latest completed sets, by id, across templates and renames, without touching today', async () => {
    const { t, bench } = await pushTemplate();
    const b = await tpl.create('PUSH B', 'PUSH');
    await tpl.addExercise(b.id, bench.id);

    await logBench('2026-11-28', t.id, [[35, 12]]);
    await logBench('2026-12-02', b.id, [
      [40, 12],
      [45, 10],
      [50, 8],
    ]);
    // Unfinished session: must not count.
    await logBench('2026-12-04', t.id, [[99, 1]], false);

    await lib.update(bench.id, 'Barbell Bench Press', 'PUSH'); // rename keeps history linked
    const { workout: today } = await repo.startWorkout('2026-12-05', t.id);
    const entry = (await repo.getWorkoutDetail(today.id))!.exercises[0]!;
    expect(entry.name).toBe('Barbell Bench Press');

    const prev = await repo.getPreviousPerformance(entry, '2026-12-05');
    expect(prev?.date).toBe('2026-12-02');
    expect(prev?.sets.map((s) => [s.setNumber, s.weight, s.reps])).toEqual([
      [1, 40, 12],
      [2, 45, 10],
      [3, 50, 8],
    ]);
    // Informational only: today's entry still has no sets.
    expect((await repo.getWorkoutDetail(today.id))!.exercises[0]!.sets).toHaveLength(0);
  });

  it('returns null when there is no completed history', async () => {
    const { bench } = await pushTemplate();
    expect(await repo.getPreviousPerformance({ libraryExerciseId: bench.id, name: bench.name }, '2026-12-05')).toBeNull();
  });

  it('free-text exercises added in a session link to the library by name', async () => {
    const { bench } = await pushTemplate();
    const w = await repo.getOrCreateWorkoutForDate('2026-12-01');
    const e = await repo.addExercise(w.id, 'bench press');
    expect(e).toMatchObject({ name: 'Bench Press', libraryExerciseId: bench.id });
    const other = await repo.addExercise(w.id, 'Something New');
    expect(other.libraryExerciseId).toBeNull();
  });
});

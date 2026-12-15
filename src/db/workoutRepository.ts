import Dexie from 'dexie';
import { db as defaultDb, type GymLogDB } from './database';
import type {
  Exercise,
  ExerciseSet,
  ExerciseWithSets,
  PreviousPerformance,
  Workout,
  WorkoutDetail,
  WorkoutSummary,
  WorkoutTemplate,
} from '../types';
import { newId } from '../utils/id';
import { isDateKey } from '../utils/date';
import { cleanExerciseName, isValidReps, isValidWeight } from '../utils/validation';
import { ValidationError } from './errors';

export { ValidationError };

/** A new, open session. Template fields are snapshots, so later template edits never reach it. */
function newSession(date: string, template: WorkoutTemplate | null): Workout {
  const now = Date.now();
  return {
    id: newId(),
    date,
    status: 'in_progress',
    startedAt: now,
    completedAt: null,
    templateId: template?.id ?? null,
    templateNameSnapshot: template?.name ?? null,
    categorySnapshot: template?.category ?? null,
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * All reads and writes of workout data go through here, so UI components never
 * touch Dexie directly. Every multi-record change runs inside a transaction.
 */
export function createWorkoutRepository(db: GymLogDB) {
  const touchWorkout = (workoutId: string) => db.workouts.update(workoutId, { updatedAt: Date.now() });

  async function touchByExercise(exerciseId: string) {
    const ex = await db.exercises.get(exerciseId);
    if (ex) await touchWorkout(ex.workoutId);
  }

  const sortSets = (sets: ExerciseSet[]) => sets.sort((a, b) => a.setNumber - b.setNumber);

  /** Copies a template's exercises into a session in template order, as name snapshots. */
  async function copyTemplateExercises(workoutId: string, templateId: string) {
    const items = await db.templateExercises
      .where('[templateId+order]')
      .between([templateId, Dexie.minKey], [templateId, Dexie.maxKey])
      .toArray();
    const library = await db.libraryExercises.bulkGet(items.map((i) => i.exerciseId));
    const now = Date.now();
    const rows: Exercise[] = [];
    items.forEach((_item, i) => {
      const lib = library[i];
      if (!lib) return; // removed from the library since: skip
      rows.push({ id: newId(), workoutId, name: lib.name, libraryExerciseId: lib.id, order: rows.length + 1, createdAt: now });
    });
    await db.exercises.bulkAdd(rows);
  }

  return {
    getWorkout: (id: string) => db.workouts.get(id),

    getWorkoutByDate: (date: string) => db.workouts.where('date').equals(date).first(),

    getLatestWorkout: () => db.workouts.orderBy('date').last(),

    /**
     * Returns the workout for `date`, creating it only if none exists.
     * Runs in a transaction and the unique index on `date` backs it up, so even a
     * double-tap cannot create two workouts for one day.
     */
    async getOrCreateWorkoutForDate(date: string): Promise<Workout> {
      if (!isDateKey(date)) throw new ValidationError('تاريخ غير صالح');
      return db.transaction('rw', db.workouts, async () => {
        const existing = await db.workouts.where('date').equals(date).first();
        if (existing) return existing;
        const workout = newSession(date, null);
        await db.workouts.add(workout);
        return workout;
      });
    },

    /**
     * Starts the session for `date` from a template (or as a free workout when
     * `templateId` is null). If that day already has a session, it is returned
     * unchanged (`resumed: true`), so a second tap never creates a duplicate.
     * Exercises are copied from the template in order, with name snapshots.
     */
    async startWorkout(date: string, templateId: string | null): Promise<{ workout: Workout; resumed: boolean }> {
      if (!isDateKey(date)) throw new ValidationError('تاريخ غير صالح');
      return db.transaction(
        'rw',
        [db.workouts, db.exercises, db.templates, db.templateExercises, db.libraryExercises],
        async () => {
          const existing = await db.workouts.where('date').equals(date).first();
          if (existing) return { workout: existing, resumed: true };
          const template = templateId ? await db.templates.get(templateId) : null;
          if (templateId && !template) throw new ValidationError('القالب غير موجود');
          const workout = newSession(date, template ?? null);
          await db.workouts.add(workout);
          if (template) await copyTemplateExercises(workout.id, template.id);
          return { workout, resumed: false };
        },
      );
    },

    /**
     * Switches a session that has no recorded sets yet to another template (or to a
     * free workout). Refused once any set exists, so recorded work is never discarded.
     */
    async applyTemplate(workoutId: string, templateId: string | null): Promise<void> {
      await db.transaction(
        'rw',
        [db.workouts, db.exercises, db.sets, db.templates, db.templateExercises, db.libraryExercises],
        async () => {
          if (!(await db.workouts.get(workoutId))) throw new ValidationError('التمرين غير موجود');
          const exerciseIds = (await db.exercises.where('workoutId').equals(workoutId).primaryKeys()) as string[];
          if (exerciseIds.length && (await db.sets.where('exerciseId').anyOf(exerciseIds).count()) > 0)
            throw new ValidationError('هذا التمرين يحتوي على مجموعات مسجّلة، لا يمكن تغيير القالب.');
          const template = templateId ? await db.templates.get(templateId) : null;
          if (templateId && !template) throw new ValidationError('القالب غير موجود');
          await db.exercises.bulkDelete(exerciseIds);
          await db.workouts.update(workoutId, {
            templateId: template?.id ?? null,
            templateNameSnapshot: template?.name ?? null,
            categorySnapshot: template?.category ?? null,
            updatedAt: Date.now(),
          });
          if (template) await copyTemplateExercises(workoutId, template.id);
        },
      );
    },

    async completeWorkout(workoutId: string): Promise<void> {
      const now = Date.now();
      await db.workouts.update(workoutId, { status: 'completed', completedAt: now, updatedAt: now });
    },

    async reopenWorkout(workoutId: string): Promise<void> {
      await db.workouts.update(workoutId, { status: 'in_progress', completedAt: null, updatedAt: Date.now() });
    },

    /** Open sessions, newest first. */
    listInProgress: () =>
      db.workouts
        .where('status')
        .equals('in_progress')
        .toArray()
        .then((list) => list.sort((a, b) => b.date.localeCompare(a.date))),

    async changeWorkoutDate(workoutId: string, date: string): Promise<void> {
      if (!isDateKey(date)) throw new ValidationError('تاريخ غير صالح');
      await db.transaction('rw', db.workouts, async () => {
        const clash = await db.workouts.where('date').equals(date).first();
        if (clash && clash.id !== workoutId) throw new ValidationError('يوجد تمرين مسجّل في هذا التاريخ بالفعل');
        await db.workouts.update(workoutId, { date, updatedAt: Date.now() });
      });
    },

    async getWorkoutDetail(workoutId: string): Promise<WorkoutDetail | null> {
      return db.transaction('r', db.workouts, db.exercises, db.sets, async () => {
        const workout = await db.workouts.get(workoutId);
        if (!workout) return null;
        const exercises = await db.exercises
          .where('[workoutId+order]')
          .between([workoutId, Dexie.minKey], [workoutId, Dexie.maxKey])
          .toArray();
        const sets = exercises.length
          ? await db.sets.where('exerciseId').anyOf(exercises.map((e) => e.id)).toArray()
          : [];
        const byExercise = new Map<string, ExerciseSet[]>();
        for (const s of sets) {
          const list = byExercise.get(s.exerciseId);
          if (list) list.push(s);
          else byExercise.set(s.exerciseId, [s]);
        }
        const withSets: ExerciseWithSets[] = exercises.map((e) => ({
          ...e,
          sets: sortSets(byExercise.get(e.id) ?? []),
        }));
        return { workout, exercises: withSets };
      });
    },

    /** History list, newest first. Reads only index keys for sets, never full set rows. */
    async listWorkoutSummaries(): Promise<WorkoutSummary[]> {
      return db.transaction('r', db.workouts, db.exercises, db.sets, async () => {
        const [workouts, exercises, setExerciseIds] = await Promise.all([
          db.workouts.orderBy('date').reverse().toArray(),
          db.exercises.toArray(),
          db.sets.orderBy('exerciseId').keys(),
        ]);
        const setsPerExercise = new Map<string, number>();
        for (const k of setExerciseIds) {
          const id = String(k);
          setsPerExercise.set(id, (setsPerExercise.get(id) ?? 0) + 1);
        }
        const perWorkout = new Map<string, { ex: number; sets: number }>();
        for (const e of exercises) {
          const agg = perWorkout.get(e.workoutId) ?? { ex: 0, sets: 0 };
          agg.ex += 1;
          agg.sets += setsPerExercise.get(e.id) ?? 0;
          perWorkout.set(e.workoutId, agg);
        }
        return workouts.map((workout) => ({
          workout,
          exerciseCount: perWorkout.get(workout.id)?.ex ?? 0,
          setCount: perWorkout.get(workout.id)?.sets ?? 0,
        }));
      });
    },

    async deleteWorkout(workoutId: string): Promise<void> {
      await db.transaction('rw', db.workouts, db.exercises, db.sets, async () => {
        const exerciseIds = (await db.exercises.where('workoutId').equals(workoutId).primaryKeys()) as string[];
        if (exerciseIds.length) await db.sets.where('exerciseId').anyOf(exerciseIds).delete();
        await db.exercises.where('workoutId').equals(workoutId).delete();
        await db.workouts.delete(workoutId);
      });
    },

    /**
     * Adds an exercise to a session. It is linked to the library exercise with the same
     * name (ignoring case) when there is one, so its history is tracked by id.
     */
    async addExercise(workoutId: string, rawName: string): Promise<Exercise> {
      const name = cleanExerciseName(rawName);
      if (!name) throw new ValidationError('اسم التمرين مطلوب');
      return db.transaction('rw', db.workouts, db.exercises, db.libraryExercises, async () => {
        if (!(await db.workouts.get(workoutId))) throw new ValidationError('التمرين غير موجود');
        const lib = await db.libraryExercises.where('name').equalsIgnoreCase(name).first();
        const last = await db.exercises
          .where('[workoutId+order]')
          .between([workoutId, Dexie.minKey], [workoutId, Dexie.maxKey])
          .last();
        const exercise: Exercise = {
          id: newId(),
          workoutId,
          name: lib?.name ?? name,
          libraryExerciseId: lib?.id ?? null,
          order: (last?.order ?? 0) + 1,
          createdAt: Date.now(),
        };
        await db.exercises.add(exercise);
        await touchWorkout(workoutId);
        return exercise;
      });
    },

    /**
     * Puts a session's exercises in the given order (drag and drop). `orderedIds` must be
     * exactly the session's current exercise ids; otherwise nothing changes.
     */
    async reorderExercises(workoutId: string, orderedIds: string[]): Promise<void> {
      await db.transaction('rw', db.workouts, db.exercises, async () => {
        const rows = await db.exercises.where('workoutId').equals(workoutId).toArray();
        const byId = new Map(rows.map((e) => [e.id, e]));
        if (orderedIds.length !== rows.length || new Set(orderedIds).size !== rows.length) return;
        if (!orderedIds.every((id) => byId.has(id))) return;
        await Promise.all(
          orderedIds.map((id, i) => (byId.get(id)!.order !== i + 1 ? db.exercises.update(id, { order: i + 1 }) : null)),
        );
        await touchWorkout(workoutId);
      });
    },

    /**
     * Edits the recorded name of a session entry (never the library). If the new name
     * matches a library exercise, the entry is linked to it; otherwise its link is kept.
     */
    async renameExercise(exerciseId: string, rawName: string): Promise<void> {
      const name = cleanExerciseName(rawName);
      if (!name) throw new ValidationError('اسم التمرين مطلوب');
      await db.transaction('rw', db.workouts, db.exercises, db.libraryExercises, async () => {
        const lib = await db.libraryExercises.where('name').equalsIgnoreCase(name).first();
        await db.exercises.update(exerciseId, lib ? { name, libraryExerciseId: lib.id } : { name });
        await touchByExercise(exerciseId);
      });
    },

    async deleteExercise(exerciseId: string): Promise<void> {
      await db.transaction('rw', db.workouts, db.exercises, db.sets, async () => {
        await touchByExercise(exerciseId);
        await db.sets.where('exerciseId').equals(exerciseId).delete();
        await db.exercises.delete(exerciseId);
      });
    },

    async addSet(exerciseId: string, weight: number, reps: number): Promise<ExerciseSet> {
      if (!isValidWeight(weight)) throw new ValidationError('الوزن غير صالح');
      if (!isValidReps(reps)) throw new ValidationError('عدد التكرارات غير صالح');
      return db.transaction('rw', db.workouts, db.exercises, db.sets, async () => {
        if (!(await db.exercises.get(exerciseId))) throw new ValidationError('التمرين غير موجود');
        const count = await db.sets.where('exerciseId').equals(exerciseId).count();
        const set: ExerciseSet = {
          id: newId(),
          exerciseId,
          weight,
          reps,
          setNumber: count + 1,
          createdAt: Date.now(),
          updatedAt: Date.now(),
        };
        await db.sets.add(set);
        await touchByExercise(exerciseId);
        return set;
      });
    },

    async updateSet(setId: string, patch: { weight?: number; reps?: number }): Promise<void> {
      if (patch.weight !== undefined && !isValidWeight(patch.weight)) throw new ValidationError('الوزن غير صالح');
      if (patch.reps !== undefined && !isValidReps(patch.reps)) throw new ValidationError('عدد التكرارات غير صالح');
      await db.transaction('rw', db.workouts, db.exercises, db.sets, async () => {
        const set = await db.sets.get(setId);
        if (!set) return;
        await db.sets.update(setId, { ...patch, updatedAt: Date.now() });
        await touchByExercise(set.exerciseId);
      });
    },

    /** Deletes a set and renumbers the remaining sets 1..n. */
    async deleteSet(setId: string): Promise<void> {
      await db.transaction('rw', db.workouts, db.exercises, db.sets, async () => {
        const set = await db.sets.get(setId);
        if (!set) return;
        await db.sets.delete(setId);
        const rest = sortSets(await db.sets.where('exerciseId').equals(set.exerciseId).toArray());
        await Promise.all(
          rest.map((s, i) => (s.setNumber !== i + 1 ? db.sets.update(s.id, { setNumber: i + 1 }) : null)),
        );
        await touchByExercise(set.exerciseId);
      });
    },

    /** Library names first, then other names used before (most recent first). For autocomplete only. */
    async getExerciseNameSuggestions(limit = 150): Promise<string[]> {
      const [library, all] = await Promise.all([
        db.libraryExercises.toArray(),
        db.exercises.orderBy('createdAt').reverse().toArray(),
      ]);
      const seen = new Set<string>();
      const out: string[] = [];
      for (const name of [...library.map((l) => l.name), ...all.map((e) => e.name)]) {
        const key = name.toLocaleLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        out.push(name);
        if (out.length >= limit) break;
      }
      return out;
    },

    /**
     * Sets of this exercise from the most recent *completed* session dated before
     * `beforeDate`. Read-only: nothing here writes to the current session.
     *  - A linked entry matches by stable library id, so renames keep their history and
     *    every template shares it. Legacy entries recorded before the library existed
     *    (no id) still match by name.
     *  - A free-text entry matches by name, ignoring case.
     */
    async getPreviousPerformance(
      ref: { libraryExerciseId: string | null; name: string },
      beforeDate: string,
    ): Promise<PreviousPerformance | null> {
      return db.transaction('r', db.workouts, db.exercises, db.sets, db.libraryExercises, async () => {
        let matches: Exercise[];
        if (ref.libraryExerciseId) {
          const lib = await db.libraryExercises.get(ref.libraryExerciseId);
          const names = [...new Set([ref.name, lib?.name].filter((n): n is string => !!n).map((n) => n.trim()))];
          const [linked, legacy] = await Promise.all([
            db.exercises.where('libraryExerciseId').equals(ref.libraryExerciseId).toArray(),
            db.exercises
              .where('name')
              .anyOfIgnoreCase(names)
              .filter((e) => !e.libraryExerciseId)
              .toArray(),
          ]);
          matches = [...linked, ...legacy];
        } else {
          matches = await db.exercises.where('name').equalsIgnoreCase(ref.name.trim()).toArray();
        }
        if (!matches.length) return null;
        const workouts = await db.workouts.bulkGet([...new Set(matches.map((m) => m.workoutId))]);
        const done = new Map(
          workouts.filter((w): w is Workout => !!w && w.status === 'completed' && w.date < beforeDate).map((w) => [w.id, w]),
        );
        const candidates = matches
          .filter((m) => done.has(m.workoutId))
          .sort((a, b) => done.get(b.workoutId)!.date.localeCompare(done.get(a.workoutId)!.date) || b.order - a.order);
        for (const ex of candidates) {
          const sets = await db.sets.where('exerciseId').equals(ex.id).toArray();
          if (sets.length) return { workoutId: ex.workoutId, date: done.get(ex.workoutId)!.date, sets: sortSets(sets) };
        }
        return null;
      });
    },
  };
}

export type WorkoutRepository = ReturnType<typeof createWorkoutRepository>;

export const workoutRepository = createWorkoutRepository(defaultDb);

import Dexie from 'dexie';
import { db as defaultDb, type GymLogDB } from './database';
import type {
  Exercise,
  ExerciseSet,
  ExerciseWithSets,
  Workout,
  WorkoutDetail,
  WorkoutSummary,
} from '../types';
import { newId } from '../utils/id';
import { isDateKey } from '../utils/date';
import { cleanExerciseName, isValidReps, isValidWeight } from '../utils/validation';

export class ValidationError extends Error {}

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
        const now = Date.now();
        const workout: Workout = { id: newId(), date, createdAt: now, updatedAt: now };
        await db.workouts.add(workout);
        return workout;
      });
    },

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

    async addExercise(workoutId: string, rawName: string): Promise<Exercise> {
      const name = cleanExerciseName(rawName);
      if (!name) throw new ValidationError('اسم التمرين مطلوب');
      return db.transaction('rw', db.workouts, db.exercises, async () => {
        if (!(await db.workouts.get(workoutId))) throw new ValidationError('التمرين غير موجود');
        const last = await db.exercises
          .where('[workoutId+order]')
          .between([workoutId, Dexie.minKey], [workoutId, Dexie.maxKey])
          .last();
        const exercise: Exercise = {
          id: newId(),
          workoutId,
          name,
          order: (last?.order ?? 0) + 1,
          createdAt: Date.now(),
        };
        await db.exercises.add(exercise);
        await touchWorkout(workoutId);
        return exercise;
      });
    },

    async renameExercise(exerciseId: string, rawName: string): Promise<void> {
      const name = cleanExerciseName(rawName);
      if (!name) throw new ValidationError('اسم التمرين مطلوب');
      await db.transaction('rw', db.workouts, db.exercises, async () => {
        await db.exercises.update(exerciseId, { name });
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
        await db.sets.update(setId, patch);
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

    /** Distinct exercise names used before, most recent first. Used for autocomplete only. */
    async getExerciseNameSuggestions(limit = 100): Promise<string[]> {
      const all = await db.exercises.orderBy('createdAt').reverse().toArray();
      const seen = new Set<string>();
      const out: string[] = [];
      for (const e of all) {
        const key = e.name.toLocaleLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        out.push(e.name);
        if (out.length >= limit) break;
      }
      return out;
    },

    /** Sets from the most recent *earlier* workout with an exercise of the same name. */
    async getPreviousPerformance(name: string, beforeDate: string): Promise<{ date: string; sets: ExerciseSet[] } | null> {
      const matches = await db.exercises.where('name').equalsIgnoreCase(name.trim()).toArray();
      if (!matches.length) return null;
      const workouts = await db.workouts.bulkGet([...new Set(matches.map((m) => m.workoutId))]);
      const dateOf = new Map(workouts.filter((w): w is Workout => !!w).map((w) => [w.id, w.date]));
      const candidates = matches
        .filter((m) => (dateOf.get(m.workoutId) ?? '') < beforeDate)
        .sort((a, b) => (dateOf.get(b.workoutId)! > dateOf.get(a.workoutId)! ? 1 : -1) || b.order - a.order);
      for (const ex of candidates) {
        const sets = await db.sets.where('exerciseId').equals(ex.id).toArray();
        if (sets.length) return { date: dateOf.get(ex.workoutId)!, sets: sortSets(sets) };
      }
      return null;
    },
  };
}

export type WorkoutRepository = ReturnType<typeof createWorkoutRepository>;

export const workoutRepository = createWorkoutRepository(defaultDb);

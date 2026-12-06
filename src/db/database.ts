import Dexie, { type EntityTable } from 'dexie';
import type { Exercise, ExerciseSet, Workout } from '../types';

export const DB_NAME = 'gymlog';

export class GymLogDB extends Dexie {
  workouts!: EntityTable<Workout, 'id'>;
  exercises!: EntityTable<Exercise, 'id'>;
  sets!: EntityTable<ExerciseSet, 'id'>;

  constructor(name = DB_NAME) {
    super(name);
    this.version(1).stores({
      // `&date` = unique index: at most one workout per calendar day.
      workouts: 'id, &date, updatedAt',
      exercises: 'id, workoutId, name, createdAt, [workoutId+order]',
      sets: 'id, exerciseId, [exerciseId+setNumber]',
    });
  }
}

export const db = new GymLogDB();

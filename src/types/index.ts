/** A training session. One per calendar day (enforced by a unique index on `date`). */
export interface Workout {
  id: string;
  /** Local calendar date, `YYYY-MM-DD`. */
  date: string;
  createdAt: number;
  updatedAt: number;
}

export interface Exercise {
  id: string;
  workoutId: string;
  name: string;
  /** Display position inside the workout, ascending. */
  order: number;
  createdAt: number;
}

export interface ExerciseSet {
  id: string;
  exerciseId: string;
  /** Kilograms, non-negative, decimals allowed (e.g. 12.5). */
  weight: number;
  /** Positive integer. */
  reps: number;
  /** 1-based, contiguous inside an exercise. */
  setNumber: number;
  createdAt: number;
}

export interface ExerciseWithSets extends Exercise {
  sets: ExerciseSet[];
}

export interface WorkoutDetail {
  workout: Workout;
  exercises: ExerciseWithSets[];
}

export interface WorkoutSummary {
  workout: Workout;
  exerciseCount: number;
  setCount: number;
}

export const BACKUP_SCHEMA_VERSION = 1;

export interface BackupFile {
  app: 'gymlog';
  schemaVersion: number;
  exportedAt: string;
  workouts: Workout[];
  exercises: Exercise[];
  sets: ExerciseSet[];
}

export interface ImportResult {
  workoutsAdded: number;
  workoutsMerged: number;
  exercisesAdded: number;
  setsAdded: number;
  skippedExisting: number;
}

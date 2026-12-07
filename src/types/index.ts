/** Training split category of a library exercise, a template, or a session. */
export type Category = 'PUSH' | 'PULL' | 'LEGS';
export const CATEGORIES: readonly Category[] = ['PUSH', 'PULL', 'LEGS'];

/** What a weekday is planned as. */
export type DayPlan = Category | 'REST';

export type WorkoutStatus = 'in_progress' | 'completed';

/**
 * A workout session (table `workouts`). One per calendar day (unique index on `date`).
 * Template fields are snapshots taken when the session started, so later template
 * edits never change history.
 */
export interface Workout {
  id: string;
  /** Local calendar date, `YYYY-MM-DD`. */
  date: string;
  status: WorkoutStatus;
  startedAt: number;
  completedAt: number | null;
  /** Template the session was started from; null for a free workout. May point to a deleted template. */
  templateId: string | null;
  templateNameSnapshot: string | null;
  categorySnapshot: Category | null;
  createdAt: number;
  updatedAt: number;
}

/** An exercise inside a session (table `exercises`). `name` is the historical snapshot. */
export interface Exercise {
  id: string;
  workoutId: string;
  name: string;
  /**
   * Stable id of the library exercise this entry was recorded for. Kept even if that
   * library exercise is deleted later, so its history stays linked. Null for legacy
   * entries and free-text exercises.
   */
  libraryExerciseId: string | null;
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
  updatedAt: number;
}

/** "My Exercises": the user's personal exercise library (table `libraryExercises`). */
export interface LibraryExercise {
  id: string;
  name: string;
  category: Category;
  createdAt: number;
  updatedAt: number;
}

export interface WorkoutTemplate {
  id: string;
  name: string;
  category: Category;
  createdAt: number;
  updatedAt: number;
}

export interface TemplateExercise {
  id: string;
  templateId: string;
  /** Library exercise id. */
  exerciseId: string;
  order: number;
}

/** One row per weekday (0 = Sunday … 6 = Saturday, as `Date.getDay()`). */
export interface ScheduleDay {
  weekday: number;
  plan: DayPlan;
  /** Assigned template; null when none is assigned yet or on REST days. */
  templateId: string | null;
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

export interface TemplateDetail {
  template: WorkoutTemplate;
  /** In display order; `exercise` is null if the library exercise no longer exists. */
  items: { item: TemplateExercise; exercise: LibraryExercise | null }[];
}

export interface PreviousPerformance {
  workoutId: string;
  date: string;
  sets: ExerciseSet[];
}

export const BACKUP_SCHEMA_VERSION = 2;

export interface BackupFile {
  app: 'gymlog';
  schemaVersion: number;
  exportedAt: string;
  workouts: Workout[];
  exercises: Exercise[];
  sets: ExerciseSet[];
  libraryExercises: LibraryExercise[];
  templates: WorkoutTemplate[];
  templateExercises: TemplateExercise[];
  schedule: ScheduleDay[];
}

export interface ImportResult {
  workoutsAdded: number;
  workoutsMerged: number;
  exercisesAdded: number;
  setsAdded: number;
  libraryAdded: number;
  templatesAdded: number;
  scheduleDaysApplied: number;
  skippedExisting: number;
}

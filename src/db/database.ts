import Dexie, { type EntityTable, type Transaction } from 'dexie';
import type {
  Exercise,
  ExerciseSet,
  LibraryExercise,
  ScheduleDay,
  TemplateExercise,
  Workout,
  WorkoutTemplate,
} from '../types';
import { defaultSchedule } from '../domain/schedule';
import { todayKey } from '../utils/date';

export const DB_NAME = 'gymlog';

/** v1 schema, kept verbatim: Dexie needs every earlier version to upgrade old databases. */
export const SCHEMA_V1 = {
  // `&date` = unique index: at most one workout per calendar day.
  workouts: 'id, &date, updatedAt',
  exercises: 'id, workoutId, name, createdAt, [workoutId+order]',
  sets: 'id, exerciseId, [exerciseId+setNumber]',
};

export class GymLogDB extends Dexie {
  workouts!: EntityTable<Workout, 'id'>;
  exercises!: EntityTable<Exercise, 'id'>;
  sets!: EntityTable<ExerciseSet, 'id'>;
  libraryExercises!: EntityTable<LibraryExercise, 'id'>;
  templates!: EntityTable<WorkoutTemplate, 'id'>;
  templateExercises!: EntityTable<TemplateExercise, 'id'>;
  schedule!: EntityTable<ScheduleDay, 'weekday'>;

  constructor(name = DB_NAME) {
    super(name);
    this.version(1).stores(SCHEMA_V1);

    /*
     * v2: PPL templates. Purely additive. No table is dropped or recreated, existing rows
     * only gain fields, and new tables are added. The upgrade runs inside IndexedDB's
     * versionchange transaction: if it throws, the database stays at v1, unchanged.
     */
    this.version(2)
      .stores({
        workouts: 'id, &date, updatedAt, status',
        exercises: 'id, workoutId, name, createdAt, [workoutId+order], libraryExerciseId',
        sets: 'id, exerciseId, [exerciseId+setNumber]',
        libraryExercises: 'id, name, category',
        templates: 'id, name, category',
        templateExercises: 'id, templateId, exerciseId, [templateId+order]',
        schedule: 'weekday',
      })
      .upgrade((tx) => migrateToV2(tx));

    // Fresh installs skip upgrade(), so seed the schedule here too.
    this.on('populate', (tx) => seedSchedule(tx));
  }
}

async function seedSchedule(tx: Transaction) {
  const table = tx.table<ScheduleDay, number>('schedule');
  if ((await table.count()) === 0) await table.bulkAdd(defaultSchedule());
}

export async function migrateToV2(tx: Transaction) {
  const today = todayKey();
  // Past workouts are history: mark them completed. Today's (or a future-dated) one stays open.
  await tx
    .table('workouts')
    .toCollection()
    .modify((w: Partial<Workout> & { date: string; createdAt: number; updatedAt: number }) => {
      const open = w.date >= today;
      w.status ??= open ? 'in_progress' : 'completed';
      w.startedAt ??= w.createdAt;
      w.completedAt ??= w.status === 'completed' ? w.updatedAt : null;
      w.templateId ??= null;
      w.templateNameSnapshot ??= null;
      w.categorySnapshot ??= null;
    });
  await tx
    .table('exercises')
    .toCollection()
    .modify((e: Partial<Exercise>) => {
      e.libraryExerciseId ??= null;
    });
  await tx
    .table('sets')
    .toCollection()
    .modify((s: Partial<ExerciseSet> & { createdAt: number }) => {
      s.updatedAt ??= s.createdAt;
    });
  await seedSchedule(tx);
}

export const db = new GymLogDB();

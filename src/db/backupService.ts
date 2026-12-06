import { db as defaultDb, type GymLogDB } from './database';
import {
  BACKUP_SCHEMA_VERSION,
  type BackupFile,
  type Exercise,
  type ExerciseSet,
  type ImportResult,
  type Workout,
} from '../types';
import { isDateKey } from '../utils/date';
import { cleanExerciseName, isValidReps, isValidWeight } from '../utils/validation';

export class BackupValidationError extends Error {}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string' && v.length > 0;
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

function fail(msg: string): never {
  throw new BackupValidationError(msg);
}

/**
 * Checks shape, value ranges, unique ids and parent/child references of a parsed
 * backup. Throws BackupValidationError with an Arabic message; nothing is written.
 */
export function validateBackup(data: unknown): BackupFile {
  if (!isObj(data)) fail('الملف ليس نسخة احتياطية صالحة.');
  if (data.app !== 'gymlog') fail('هذا الملف ليس نسخة احتياطية من GymLog.');
  if (!isNum(data.schemaVersion)) fail('إصدار النسخة الاحتياطية مفقود.');
  if (data.schemaVersion > BACKUP_SCHEMA_VERSION)
    fail('هذه النسخة من إصدار أحدث من التطبيق. حدّث التطبيق أولاً.');
  if (!Array.isArray(data.workouts) || !Array.isArray(data.exercises) || !Array.isArray(data.sets))
    fail('بنية الملف غير مكتملة.');

  const workoutIds = new Set<string>();
  const dates = new Set<string>();
  const workouts: Workout[] = data.workouts.map((w, i) => {
    if (!isObj(w) || !isStr(w.id) || !isDateKey(w.date) || !isNum(w.createdAt) || !isNum(w.updatedAt))
      fail(`سجل تمرين غير صالح (رقم ${i + 1}).`);
    if (workoutIds.has(w.id)) fail('معرّفات تمارين مكررة في الملف.');
    if (dates.has(w.date)) fail(`يوجد أكثر من تمرين بتاريخ ${w.date} في الملف.`);
    workoutIds.add(w.id);
    dates.add(w.date);
    return { id: w.id, date: w.date, createdAt: w.createdAt, updatedAt: w.updatedAt };
  });

  const exerciseIds = new Set<string>();
  const exercises: Exercise[] = data.exercises.map((e, i) => {
    const name = isObj(e) && typeof e.name === 'string' ? cleanExerciseName(e.name) : null;
    if (!isObj(e) || !isStr(e.id) || !isStr(e.workoutId) || !name || !isNum(e.order) || !isNum(e.createdAt))
      fail(`سجل تمرين فرعي غير صالح (رقم ${i + 1}).`);
    if (!workoutIds.has(e.workoutId)) fail('يوجد تمرين فرعي غير مرتبط بأي جلسة.');
    if (exerciseIds.has(e.id)) fail('معرّفات مكررة في الملف.');
    exerciseIds.add(e.id);
    return { id: e.id, workoutId: e.workoutId, name, order: e.order, createdAt: e.createdAt };
  });

  const setIds = new Set<string>();
  const sets: ExerciseSet[] = data.sets.map((s, i) => {
    if (
      !isObj(s) ||
      !isStr(s.id) ||
      !isStr(s.exerciseId) ||
      !isValidWeight(s.weight) ||
      !isValidReps(s.reps) ||
      !isNum(s.setNumber) ||
      !isNum(s.createdAt)
    )
      fail(`سجل مجموعة غير صالح (رقم ${i + 1}).`);
    if (!exerciseIds.has(s.exerciseId)) fail('توجد مجموعة غير مرتبطة بأي تمرين.');
    if (setIds.has(s.id)) fail('معرّفات مكررة في الملف.');
    setIds.add(s.id);
    return {
      id: s.id,
      exerciseId: s.exerciseId,
      weight: s.weight,
      reps: s.reps,
      setNumber: s.setNumber,
      createdAt: s.createdAt,
    };
  });

  return {
    app: 'gymlog',
    schemaVersion: data.schemaVersion,
    exportedAt: typeof data.exportedAt === 'string' ? data.exportedAt : '',
    workouts,
    exercises,
    sets,
  };
}

export function createBackupService(db: GymLogDB) {
  return {
    async exportBackup(): Promise<BackupFile> {
      return db.transaction('r', db.workouts, db.exercises, db.sets, async () => ({
        app: 'gymlog' as const,
        schemaVersion: BACKUP_SCHEMA_VERSION,
        exportedAt: new Date().toISOString(),
        workouts: await db.workouts.orderBy('date').toArray(),
        exercises: await db.exercises.toArray(),
        sets: await db.sets.toArray(),
      }));
    },

    /**
     * Merges a validated backup into the database in one transaction. It never
     * overwrites or deletes existing records:
     *  - A record whose id already exists is skipped (re-importing is harmless).
     *  - A backup workout on a date that already has a different workout is merged
     *    into that workout: its exercises are appended after the existing ones.
     * If anything fails, the transaction rolls back and the database is unchanged.
     */
    async importBackup(backup: BackupFile): Promise<ImportResult> {
      const result: ImportResult = {
        workoutsAdded: 0,
        workoutsMerged: 0,
        exercisesAdded: 0,
        setsAdded: 0,
        skippedExisting: 0,
      };
      await db.transaction('rw', db.workouts, db.exercises, db.sets, async () => {
        const workoutIdMap = new Map<string, string>(); // backup id -> db id
        const touched = new Set<string>();

        for (const w of backup.workouts) {
          if (await db.workouts.get(w.id)) {
            workoutIdMap.set(w.id, w.id);
            result.skippedExisting++;
            continue;
          }
          const sameDate = await db.workouts.where('date').equals(w.date).first();
          if (sameDate) {
            workoutIdMap.set(w.id, sameDate.id);
            touched.add(sameDate.id);
            result.workoutsMerged++;
          } else {
            await db.workouts.add(w);
            workoutIdMap.set(w.id, w.id);
            result.workoutsAdded++;
          }
        }

        // Next free `order` slot per target workout, for appended exercises.
        const nextOrder = new Map<string, number>();
        const orderFor = async (workoutId: string) => {
          if (!nextOrder.has(workoutId)) {
            const existing = await db.exercises.where('workoutId').equals(workoutId).toArray();
            nextOrder.set(workoutId, existing.reduce((m, e) => Math.max(m, e.order), 0) + 1);
          }
          const n = nextOrder.get(workoutId)!;
          nextOrder.set(workoutId, n + 1);
          return n;
        };

        const sortedExercises = [...backup.exercises].sort((a, b) => a.order - b.order);
        for (const e of sortedExercises) {
          if (await db.exercises.get(e.id)) {
            result.skippedExisting++;
            continue;
          }
          const workoutId = workoutIdMap.get(e.workoutId)!;
          await db.exercises.add({ ...e, workoutId, order: await orderFor(workoutId) });
          result.exercisesAdded++;
        }

        // Group new sets per exercise and number them after any existing sets.
        const newSets = new Map<string, ExerciseSet[]>();
        for (const s of backup.sets) {
          if (await db.sets.get(s.id)) {
            result.skippedExisting++;
            continue;
          }
          const list = newSets.get(s.exerciseId) ?? [];
          list.push(s);
          newSets.set(s.exerciseId, list);
        }
        for (const [exerciseId, list] of newSets) {
          const start = await db.sets.where('exerciseId').equals(exerciseId).count();
          list.sort((a, b) => a.setNumber - b.setNumber);
          await db.sets.bulkAdd(list.map((s, i) => ({ ...s, setNumber: start + i + 1 })));
          result.setsAdded += list.length;
        }

        const now = Date.now();
        for (const id of touched) await db.workouts.update(id, { updatedAt: now });
      });
      return result;
    },

    async clearAllData(): Promise<void> {
      await db.transaction('rw', db.workouts, db.exercises, db.sets, async () => {
        await Promise.all([db.sets.clear(), db.exercises.clear(), db.workouts.clear()]);
      });
    },
  };
}

export const backupService = createBackupService(defaultDb);

export function parseBackupText(text: string): BackupFile {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new BackupValidationError('تعذّرت قراءة الملف: ليس ملف JSON صالحاً.');
  }
  return validateBackup(parsed);
}

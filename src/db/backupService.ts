import { db as defaultDb, type GymLogDB } from './database';
import {
  BACKUP_SCHEMA_VERSION,
  type BackupFile,
  type Exercise,
  type ExerciseSet,
  type ImportResult,
  type LibraryExercise,
  type ScheduleDay,
  type TemplateExercise,
  type Workout,
  type WorkoutTemplate,
} from '../types';
import { defaultSchedule, isCategory, isDayPlan } from '../domain/schedule';
import { isDateKey, todayKey } from '../utils/date';
import { cleanExerciseName, isValidReps, isValidWeight } from '../utils/validation';

export class BackupValidationError extends Error {}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string' && v.length > 0;
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const optStr = (v: unknown): v is string | null | undefined => v === undefined || v === null || isStr(v);
const optNum = (v: unknown): v is number | null | undefined => v === undefined || v === null || isNum(v);

function fail(msg: string): never {
  throw new BackupValidationError(msg);
}

function optArray(data: Record<string, unknown>, key: string): unknown[] {
  const v = data[key];
  if (v === undefined) return [];
  if (!Array.isArray(v)) fail('بنية الملف غير مكتملة.');
  return v;
}

/**
 * Checks shape, value ranges, unique ids and references of a parsed backup, and
 * upgrades version 1 files (no templates or library) to the current shape.
 * Throws BackupValidationError with an Arabic message; nothing is written.
 */
export function validateBackup(data: unknown): BackupFile {
  if (!isObj(data)) fail('الملف ليس نسخة احتياطية صالحة.');
  if (data.app !== 'gymlog') fail('هذا الملف ليس نسخة احتياطية من GymLog.');
  if (!isNum(data.schemaVersion)) fail('إصدار النسخة الاحتياطية مفقود.');
  if (data.schemaVersion > BACKUP_SCHEMA_VERSION) fail('هذه النسخة من إصدار أحدث من التطبيق. حدّث التطبيق أولاً.');
  if (!Array.isArray(data.workouts) || !Array.isArray(data.exercises) || !Array.isArray(data.sets))
    fail('بنية الملف غير مكتملة.');

  // ---- Library ----
  const libraryIds = new Set<string>();
  const libraryNames = new Set<string>();
  const libraryExercises: LibraryExercise[] = optArray(data, 'libraryExercises').map((l, i) => {
    const name = isObj(l) && typeof l.name === 'string' ? cleanExerciseName(l.name) : null;
    if (!isObj(l) || !isStr(l.id) || !name || !isCategory(l.category) || !isNum(l.createdAt) || !isNum(l.updatedAt))
      fail(`تمرين غير صالح في «تماريني» (رقم ${i + 1}).`);
    if (libraryIds.has(l.id)) fail('معرّفات مكررة في الملف.');
    if (libraryNames.has(name.toLocaleLowerCase())) fail(`اسم مكرر في «تماريني»: ${name}`);
    libraryIds.add(l.id);
    libraryNames.add(name.toLocaleLowerCase());
    return { id: l.id, name, category: l.category, createdAt: l.createdAt, updatedAt: l.updatedAt };
  });

  // ---- Templates ----
  const templateIds = new Set<string>();
  const templates: WorkoutTemplate[] = optArray(data, 'templates').map((t, i) => {
    const name = isObj(t) && typeof t.name === 'string' ? cleanExerciseName(t.name) : null;
    if (!isObj(t) || !isStr(t.id) || !name || !isCategory(t.category) || !isNum(t.createdAt) || !isNum(t.updatedAt))
      fail(`قالب غير صالح (رقم ${i + 1}).`);
    if (templateIds.has(t.id)) fail('معرّفات مكررة في الملف.');
    templateIds.add(t.id);
    return { id: t.id, name, category: t.category, createdAt: t.createdAt, updatedAt: t.updatedAt };
  });

  const itemIds = new Set<string>();
  const templateExercises: TemplateExercise[] = optArray(data, 'templateExercises').map((it, i) => {
    if (!isObj(it) || !isStr(it.id) || !isStr(it.templateId) || !isStr(it.exerciseId) || !isNum(it.order))
      fail(`سجل تمرين داخل قالب غير صالح (رقم ${i + 1}).`);
    if (!templateIds.has(it.templateId)) fail('يوجد تمرين غير مرتبط بأي قالب.');
    if (!libraryIds.has(it.exerciseId)) fail('قالب يشير إلى تمرين غير موجود في «تماريني».');
    if (itemIds.has(it.id)) fail('معرّفات مكررة في الملف.');
    itemIds.add(it.id);
    return { id: it.id, templateId: it.templateId, exerciseId: it.exerciseId, order: it.order };
  });

  const weekdays = new Set<number>();
  const schedule: ScheduleDay[] = optArray(data, 'schedule').map((d, i) => {
    if (
      !isObj(d) ||
      !Number.isInteger(d.weekday) ||
      (d.weekday as number) < 0 ||
      (d.weekday as number) > 6 ||
      !isDayPlan(d.plan) ||
      !optStr(d.templateId)
    )
      fail(`يوم غير صالح في الجدول (رقم ${i + 1}).`);
    const weekday = d.weekday as number;
    if (weekdays.has(weekday)) fail('يوم مكرر في الجدول.');
    if (d.templateId && !templateIds.has(d.templateId)) fail('الجدول يشير إلى قالب غير موجود.');
    weekdays.add(weekday);
    return { weekday, plan: d.plan, templateId: d.templateId ?? null };
  });

  // ---- Sessions ----
  const today = todayKey();
  const workoutIds = new Set<string>();
  const dates = new Set<string>();
  const workouts: Workout[] = data.workouts.map((w, i) => {
    if (!isObj(w) || !isStr(w.id) || !isDateKey(w.date) || !isNum(w.createdAt) || !isNum(w.updatedAt))
      fail(`سجل تمرين غير صالح (رقم ${i + 1}).`);
    if (w.status !== undefined && w.status !== 'in_progress' && w.status !== 'completed')
      fail(`حالة تمرين غير صالحة (رقم ${i + 1}).`);
    if (!optNum(w.startedAt) || !optNum(w.completedAt) || !optStr(w.templateId) || !optStr(w.templateNameSnapshot))
      fail(`سجل تمرين غير صالح (رقم ${i + 1}).`);
    if (w.categorySnapshot != null && !isCategory(w.categorySnapshot)) fail(`سجل تمرين غير صالح (رقم ${i + 1}).`);
    if (workoutIds.has(w.id)) fail('معرّفات تمارين مكررة في الملف.');
    if (dates.has(w.date)) fail(`يوجد أكثر من تمرين بتاريخ ${w.date} في الملف.`);
    workoutIds.add(w.id);
    dates.add(w.date);
    // Version 1 files have no status: past days are history, today stays open (same rule as the DB migration).
    const status = (w.status as Workout['status'] | undefined) ?? (w.date >= today ? 'in_progress' : 'completed');
    return {
      id: w.id,
      date: w.date,
      status,
      startedAt: w.startedAt ?? w.createdAt,
      completedAt: w.completedAt ?? (status === 'completed' ? w.updatedAt : null),
      templateId: w.templateId ?? null,
      templateNameSnapshot: w.templateNameSnapshot ?? null,
      categorySnapshot: (w.categorySnapshot as Workout['categorySnapshot']) ?? null,
      createdAt: w.createdAt,
      updatedAt: w.updatedAt,
    };
  });

  const exerciseIds = new Set<string>();
  const exercises: Exercise[] = data.exercises.map((e, i) => {
    const name = isObj(e) && typeof e.name === 'string' ? cleanExerciseName(e.name) : null;
    if (!isObj(e) || !isStr(e.id) || !isStr(e.workoutId) || !name || !isNum(e.order) || !isNum(e.createdAt))
      fail(`سجل تمرين فرعي غير صالح (رقم ${i + 1}).`);
    if (!optStr(e.libraryExerciseId)) fail(`سجل تمرين فرعي غير صالح (رقم ${i + 1}).`);
    if (!workoutIds.has(e.workoutId)) fail('يوجد تمرين فرعي غير مرتبط بأي جلسة.');
    if (exerciseIds.has(e.id)) fail('معرّفات مكررة في الملف.');
    exerciseIds.add(e.id);
    // libraryExerciseId may point to a deleted library exercise: that is valid history.
    return {
      id: e.id,
      workoutId: e.workoutId,
      name,
      libraryExerciseId: e.libraryExerciseId ?? null,
      order: e.order,
      createdAt: e.createdAt,
    };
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
      !isNum(s.createdAt) ||
      !optNum(s.updatedAt)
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
      updatedAt: s.updatedAt ?? s.createdAt,
    };
  });

  return {
    app: 'gymlog',
    schemaVersion: data.schemaVersion,
    exportedAt: typeof data.exportedAt === 'string' ? data.exportedAt : '',
    workouts,
    exercises,
    sets,
    libraryExercises,
    templates,
    templateExercises,
    schedule,
  };
}

export function createBackupService(db: GymLogDB) {
  const allTables = () => [
    db.workouts,
    db.exercises,
    db.sets,
    db.libraryExercises,
    db.templates,
    db.templateExercises,
    db.schedule,
  ];

  return {
    async exportBackup(): Promise<BackupFile> {
      return db.transaction('r', allTables(), async () => ({
        app: 'gymlog' as const,
        schemaVersion: BACKUP_SCHEMA_VERSION,
        exportedAt: new Date().toISOString(),
        workouts: await db.workouts.orderBy('date').toArray(),
        exercises: await db.exercises.toArray(),
        sets: await db.sets.toArray(),
        libraryExercises: await db.libraryExercises.toArray(),
        templates: await db.templates.toArray(),
        templateExercises: await db.templateExercises.toArray(),
        schedule: await db.schedule.toArray(),
      }));
    },

    /**
     * Merges a validated backup into the database in one transaction. It never
     * overwrites or deletes existing records:
     *  - A record whose id already exists is skipped (re-importing is harmless). A
     *    template that already exists keeps its current exercises.
     *  - A library exercise whose name already exists (ignoring case) is merged into
     *    the existing one, and references to it are pointed there.
     *  - A backup workout on a date that already has a different workout is merged
     *    into that workout: its exercises are appended after the existing ones.
     *  - A schedule day is taken from the backup only if the device has no template
     *    assigned to that day.
     * If anything fails, the transaction rolls back and the database is unchanged.
     */
    async importBackup(backup: BackupFile): Promise<ImportResult> {
      const result: ImportResult = {
        workoutsAdded: 0,
        workoutsMerged: 0,
        exercisesAdded: 0,
        setsAdded: 0,
        libraryAdded: 0,
        templatesAdded: 0,
        scheduleDaysApplied: 0,
        skippedExisting: 0,
      };
      await db.transaction('rw', allTables(), async () => {
        // ---- Library: backup id -> db id ----
        const libraryMap = new Map<string, string>();
        for (const l of backup.libraryExercises) {
          if (await db.libraryExercises.get(l.id)) {
            libraryMap.set(l.id, l.id);
            result.skippedExisting++;
            continue;
          }
          const sameName = await db.libraryExercises.where('name').equalsIgnoreCase(l.name).first();
          if (sameName) {
            libraryMap.set(l.id, sameName.id);
            result.skippedExisting++;
            continue;
          }
          await db.libraryExercises.add(l);
          libraryMap.set(l.id, l.id);
          result.libraryAdded++;
        }

        // ---- Templates (only new ones receive exercises) ----
        const newTemplates = new Set<string>();
        for (const t of backup.templates) {
          if (await db.templates.get(t.id)) {
            result.skippedExisting++;
            continue;
          }
          await db.templates.add(t);
          newTemplates.add(t.id);
          result.templatesAdded++;
        }
        for (const it of backup.templateExercises) {
          if (!newTemplates.has(it.templateId) || (await db.templateExercises.get(it.id))) {
            result.skippedExisting++;
            continue;
          }
          await db.templateExercises.add({ ...it, exerciseId: libraryMap.get(it.exerciseId) ?? it.exerciseId });
        }

        // ---- Schedule: fill only days without an assigned template ----
        for (const d of backup.schedule) {
          if (!d.templateId) continue;
          const local = await db.schedule.get(d.weekday);
          if (local?.templateId) continue;
          await db.schedule.put({ weekday: d.weekday, plan: d.plan, templateId: d.templateId });
          result.scheduleDaysApplied++;
        }

        // ---- Sessions ----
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
          const libraryExerciseId = e.libraryExerciseId ? (libraryMap.get(e.libraryExerciseId) ?? e.libraryExerciseId) : null;
          await db.exercises.add({ ...e, workoutId, libraryExerciseId, order: await orderFor(workoutId) });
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

    /** Deletes everything and puts the weekly plan back to its initial state. */
    async clearAllData(): Promise<void> {
      await db.transaction('rw', allTables(), async () => {
        await Promise.all(allTables().map((t) => t.clear()));
        await db.schedule.bulkAdd(defaultSchedule());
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

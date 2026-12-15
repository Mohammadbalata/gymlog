import Dexie from 'dexie';
import { db as defaultDb, type GymLogDB } from './database';
import type { Category, DayPlan, ScheduleDay, TemplateDetail, TemplateExercise, WorkoutTemplate } from '../types';
import { isCategory, isDayPlan, WEEK_ORDER } from '../domain/schedule';
import { newId } from '../utils/id';
import { cleanExerciseName } from '../utils/validation';
import { ValidationError } from './errors';
import { sortByName } from './libraryRepository';

/** Workout templates, their ordered exercises, and the weekly schedule that assigns them. */
export function createTemplateRepository(db: GymLogDB) {
  const itemsOf = (templateId: string) =>
    db.templateExercises
      .where('[templateId+order]')
      .between([templateId, Dexie.minKey], [templateId, Dexie.maxKey])
      .toArray();

  const touch = (templateId: string) => db.templates.update(templateId, { updatedAt: Date.now() });

  /** Rewrites `order` as 1..n in the given sequence. */
  async function renumber(items: TemplateExercise[]) {
    await Promise.all(items.map((it, i) => (it.order !== i + 1 ? db.templateExercises.update(it.id, { order: i + 1 }) : null)));
  }

  function cleanName(raw: string) {
    const name = cleanExerciseName(raw);
    if (!name) throw new ValidationError('اسم القالب مطلوب');
    return name;
  }

  return {
    list: () => db.templates.toArray().then(sortByName),

    get: (id: string) => db.templates.get(id),

    async getDetail(id: string): Promise<TemplateDetail | null> {
      return db.transaction('r', db.templates, db.templateExercises, db.libraryExercises, async () => {
        const template = await db.templates.get(id);
        if (!template) return null;
        const items = await itemsOf(id);
        const exercises = await db.libraryExercises.bulkGet(items.map((i) => i.exerciseId));
        return { template, items: items.map((item, i) => ({ item, exercise: exercises[i] ?? null })) };
      });
    },

    /** Exercise counts per template, for list screens. */
    async countsByTemplate(): Promise<Map<string, number>> {
      const keys = await db.templateExercises.orderBy('templateId').keys();
      const out = new Map<string, number>();
      for (const k of keys) out.set(String(k), (out.get(String(k)) ?? 0) + 1);
      return out;
    },

    /**
     * Creates an empty template. Days planned for this category that have no template yet
     * get it assigned, so the first PUSH template covers Saturday and Wednesday by default.
     */
    async create(rawName: string, category: Category): Promise<WorkoutTemplate> {
      const name = cleanName(rawName);
      if (!isCategory(category)) throw new ValidationError('اختر التصنيف');
      return db.transaction('rw', db.templates, db.schedule, async () => {
        const now = Date.now();
        const t: WorkoutTemplate = { id: newId(), name, category, createdAt: now, updatedAt: now };
        await db.templates.add(t);
        await db.schedule
          .filter((d) => d.plan === category && !d.templateId)
          .modify({ templateId: t.id });
        return t;
      });
    },

    async rename(id: string, rawName: string): Promise<void> {
      const name = cleanName(rawName);
      await db.templates.update(id, { name, updatedAt: Date.now() });
    },

    /** Changing the category also moves the days this template is assigned to. */
    async setCategory(id: string, category: Category): Promise<void> {
      if (!isCategory(category)) throw new ValidationError('اختر التصنيف');
      await db.transaction('rw', db.templates, db.schedule, async () => {
        await db.templates.update(id, { category, updatedAt: Date.now() });
        await db.schedule.filter((d) => d.templateId === id).modify({ plan: category });
      });
    },

    async addExercise(templateId: string, exerciseId: string): Promise<void> {
      await db.transaction('rw', db.templates, db.templateExercises, db.libraryExercises, async () => {
        if (!(await db.templates.get(templateId))) throw new ValidationError('القالب غير موجود');
        if (!(await db.libraryExercises.get(exerciseId))) throw new ValidationError('التمرين غير موجود');
        const items = await itemsOf(templateId);
        await db.templateExercises.add({
          id: newId(),
          templateId,
          exerciseId,
          order: (items[items.length - 1]?.order ?? 0) + 1,
        });
        await touch(templateId);
      });
    },

    async removeItem(itemId: string): Promise<void> {
      await db.transaction('rw', db.templates, db.templateExercises, async () => {
        const item = await db.templateExercises.get(itemId);
        if (!item) return;
        await db.templateExercises.delete(itemId);
        await renumber(await itemsOf(item.templateId));
        await touch(item.templateId);
      });
    },

    /** Moves an exercise one step up (-1) or down (+1) inside its template. */
    async moveItem(itemId: string, delta: -1 | 1): Promise<void> {
      await db.transaction('rw', db.templates, db.templateExercises, async () => {
        const item = await db.templateExercises.get(itemId);
        if (!item) return;
        const items = await itemsOf(item.templateId);
        const from = items.findIndex((i) => i.id === itemId);
        const to = from + delta;
        if (from < 0 || to < 0 || to >= items.length) return;
        [items[from], items[to]] = [items[to]!, items[from]!];
        await renumber(items);
        await touch(item.templateId);
      });
    },

    /**
     * Puts a template's exercises in the given order (drag and drop). `orderedIds` must
     * be exactly the template's current item ids; otherwise nothing changes.
     */
    async reorderItems(templateId: string, orderedIds: string[]): Promise<void> {
      await db.transaction('rw', db.templates, db.templateExercises, async () => {
        const items = await itemsOf(templateId);
        const byId = new Map(items.map((i) => [i.id, i]));
        if (orderedIds.length !== items.length || new Set(orderedIds).size !== items.length) return;
        if (!orderedIds.every((id) => byId.has(id))) return;
        await renumber(orderedIds.map((id) => byId.get(id)!));
        await touch(templateId);
      });
    },

    /** Copies name (with a suffix), category and exercises. The copy gets no weekdays. */
    async duplicate(id: string): Promise<WorkoutTemplate> {
      return db.transaction('rw', db.templates, db.templateExercises, async () => {
        const src = await db.templates.get(id);
        if (!src) throw new ValidationError('القالب غير موجود');
        const now = Date.now();
        const copy: WorkoutTemplate = {
          id: newId(),
          name: cleanExerciseName(`${src.name} (نسخة)`)!,
          category: src.category,
          createdAt: now,
          updatedAt: now,
        };
        await db.templates.add(copy);
        const items = await itemsOf(id);
        await db.templateExercises.bulkAdd(
          items.map((it, i) => ({ id: newId(), templateId: copy.id, exerciseId: it.exerciseId, order: i + 1 })),
        );
        return copy;
      });
    },

    /** Deletes the template. Its weekdays keep their category with no template; sessions keep their snapshots. */
    async remove(id: string): Promise<void> {
      await db.transaction('rw', db.templates, db.templateExercises, db.schedule, async () => {
        await db.templateExercises.where('templateId').equals(id).delete();
        await db.schedule.filter((d) => d.templateId === id).modify({ templateId: null });
        await db.templates.delete(id);
      });
    },

    // ---- Weekly schedule ----

    /** All seven days, in week order starting Saturday. Missing rows read as REST. */
    async getSchedule(): Promise<ScheduleDay[]> {
      const rows = await db.schedule.toArray();
      return WEEK_ORDER.map((weekday) => rows.find((r) => r.weekday === weekday) ?? { weekday, plan: 'REST', templateId: null });
    },

    /**
     * Sets one day. With a template, the plan follows the template's category.
     * Without one, the day is REST or a category waiting for a template.
     */
    async setDay(weekday: number, plan: DayPlan, templateId: string | null): Promise<void> {
      if (!Number.isInteger(weekday) || weekday < 0 || weekday > 6) throw new ValidationError('يوم غير صالح');
      if (!isDayPlan(plan)) throw new ValidationError('خطة غير صالحة');
      await db.transaction('rw', db.templates, db.schedule, async () => {
        if (templateId) {
          const t = await db.templates.get(templateId);
          if (!t) throw new ValidationError('القالب غير موجود');
          await db.schedule.put({ weekday, plan: t.category, templateId });
        } else {
          await db.schedule.put({ weekday, plan, templateId: null });
        }
      });
    },

    /** Assigns a template to exactly these weekdays. Days removed from it become REST. */
    async setTemplateDays(templateId: string, weekdays: number[]): Promise<void> {
      await db.transaction('rw', db.templates, db.schedule, async () => {
        const t = await db.templates.get(templateId);
        if (!t) throw new ValidationError('القالب غير موجود');
        const wanted = new Set(weekdays);
        for (const weekday of WEEK_ORDER) {
          const row = await db.schedule.get(weekday);
          if (wanted.has(weekday)) await db.schedule.put({ weekday, plan: t.category, templateId });
          else if (row?.templateId === templateId) await db.schedule.put({ weekday, plan: 'REST', templateId: null });
        }
      });
    },
  };
}

export type TemplateRepository = ReturnType<typeof createTemplateRepository>;
export const templateRepository = createTemplateRepository(defaultDb);

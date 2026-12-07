import type { Category, DayPlan, ScheduleDay, WorkoutTemplate } from '../types';

/**
 * Initial weekly plan, used only to seed the `schedule` table once. After that the
 * schedule lives in IndexedDB and the UI reads it from there.
 * Keys are `Date.getDay()` values (0 = Sunday).
 */
export const DEFAULT_WEEKLY_PLAN: Record<number, DayPlan> = {
  6: 'PUSH', // Saturday
  0: 'PULL', // Sunday
  1: 'LEGS', // Monday
  2: 'REST', // Tuesday
  3: 'PUSH', // Wednesday
  4: 'PULL', // Thursday
  5: 'REST', // Friday
};

export function defaultSchedule(): ScheduleDay[] {
  return WEEK_ORDER.map((weekday) => ({ weekday, plan: DEFAULT_WEEKLY_PLAN[weekday]!, templateId: null }));
}

/** Display order of the week, starting on Saturday. */
export const WEEK_ORDER = [6, 0, 1, 2, 3, 4, 5] as const;

export const WEEKDAY_NAMES = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'] as const;

export const CATEGORY_LABELS: Record<DayPlan, string> = {
  PUSH: 'دفع',
  PULL: 'سحب',
  LEGS: 'أرجل',
  REST: 'راحة',
};

/** Weekday in the device's local timezone. */
export const localWeekday = (now = new Date()) => now.getDay();

export interface DayResolution {
  weekday: number;
  plan: DayPlan;
  /** The assigned template, or (if none is assigned) the first template of the day's category. */
  template: WorkoutTemplate | null;
  /** True when `template` came from the assignment rather than the category fallback. */
  assigned: boolean;
}

/** Works out what to suggest for a weekday from the stored schedule and templates. */
export function resolveDay(weekday: number, schedule: ScheduleDay[], templates: WorkoutTemplate[]): DayResolution {
  const row = schedule.find((d) => d.weekday === weekday);
  const plan: DayPlan = row?.plan ?? 'REST';
  if (plan === 'REST') return { weekday, plan, template: null, assigned: false };
  const assigned = row?.templateId ? templates.find((t) => t.id === row.templateId) : undefined;
  if (assigned) return { weekday, plan, template: assigned, assigned: true };
  const fallback = [...templates]
    .filter((t) => t.category === plan)
    .sort((a, b) => a.createdAt - b.createdAt)[0];
  return { weekday, plan, template: fallback ?? null, assigned: false };
}

export const isCategory = (v: unknown): v is Category => v === 'PUSH' || v === 'PULL' || v === 'LEGS';
export const isDayPlan = (v: unknown): v is DayPlan => v === 'REST' || isCategory(v);

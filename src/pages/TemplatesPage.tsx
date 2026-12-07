import { useState, type FormEvent } from 'react';
import { templateRepository as tpl } from '../db/templateRepository';
import { ValidationError } from '../db/errors';
import { useSchedule, useTemplateCounts, useTemplates } from '../hooks/useWorkoutData';
import { navigate } from '../hooks/useHashRoute';
import { CATEGORIES, type Category, type DayPlan, type ScheduleDay, type WorkoutTemplate } from '../types';
import { CATEGORY_LABELS, localWeekday, WEEKDAY_NAMES } from '../domain/schedule';
import { cleanExerciseName } from '../utils/validation';
import { Page } from '../components/layout/Page';
import { PageHeader } from '../components/layout/PageHeader';
import { Button } from '../components/common/Button';
import { Icon } from '../components/common/Icon';
import { CategoryBadge } from '../components/ppl/CategoryBadge';
import { CategoryPicker } from '../components/ppl/CategoryPicker';

/** Select value for a day: `t:<templateId>` or `p:<plan>` (no template). */
const dayValue = (d: ScheduleDay) => (d.templateId ? `t:${d.templateId}` : `p:${d.plan}`);

function ScheduleRow({ day, templates, isToday }: { day: ScheduleDay; templates: WorkoutTemplate[]; isToday: boolean }) {
  const onChange = (v: string) => {
    if (v.startsWith('t:')) void tpl.setDay(day.weekday, 'REST', v.slice(2));
    else void tpl.setDay(day.weekday, v.slice(2) as DayPlan, null);
  };
  const missing = day.templateId && !templates.some((t) => t.id === day.templateId);
  return (
    <li className="flex min-h-14 items-center gap-3 px-4 py-2">
      <span className={`w-20 shrink-0 font-semibold ${isToday ? 'text-primary' : ''}`}>
        {WEEKDAY_NAMES[day.weekday]}
        {isToday && <span className="block text-[11px] font-normal">اليوم</span>}
      </span>
      <CategoryBadge plan={day.plan} />
      <select
        aria-label={`خطة يوم ${WEEKDAY_NAMES[day.weekday]}`}
        value={missing ? `p:${day.plan}` : dayValue(day)}
        onChange={(e) => onChange(e.target.value)}
        className="h-11 min-w-0 flex-1 rounded-xl border border-line bg-bg px-2 text-[15px] text-fg outline-none focus:border-primary"
      >
        <option value="p:REST">راحة</option>
        {CATEGORIES.map((c) => (
          <optgroup key={c} label={`${c} · ${CATEGORY_LABELS[c]}`}>
            {templates
              .filter((t) => t.category === c)
              .map((t) => (
                <option key={t.id} value={`t:${t.id}`}>
                  {t.name}
                </option>
              ))}
            <option value={`p:${c}`}>{c} · بلا قالب</option>
          </optgroup>
        ))}
      </select>
    </li>
  );
}

function NewTemplateForm({ onDone }: { onDone: () => void }) {
  const [name, setName] = useState('');
  const [category, setCategory] = useState<Category | null>(null);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!cleanExerciseName(name)) return setError('اسم القالب مطلوب');
    if (!category) return setError('اختر التصنيف');
    try {
      const t = await tpl.create(name, category);
      onDone();
      navigate(`/templates/${t.id}`);
    } catch (err) {
      setError(err instanceof ValidationError ? err.message : 'تعذّر الحفظ');
    }
  };

  return (
    <form onSubmit={submit} className="space-y-3 rounded-3xl border border-primary/40 bg-card p-4">
      <input
        autoFocus
        dir="auto"
        value={name}
        aria-label="اسم القالب"
        enterKeyHint="done"
        autoComplete="off"
        placeholder="مثال: PUSH A"
        onChange={(e) => {
          setName(e.target.value);
          setError(null);
        }}
        className="h-12 w-full rounded-xl border border-line bg-bg px-3 text-lg outline-none focus:border-primary"
      />
      <CategoryPicker value={category} onChange={(c) => (setCategory(c), setError(null))} />
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      <div className="grid grid-cols-2 gap-3">
        <Button onClick={onDone}>إلغاء</Button>
        <Button type="submit" variant="primary">
          إنشاء
        </Button>
      </div>
    </form>
  );
}

export function TemplatesPage() {
  const templates = useTemplates();
  const schedule = useSchedule();
  const counts = useTemplateCounts();
  const [creating, setCreating] = useState(false);
  const today = localWeekday();

  const daysOf = (id: string) =>
    (schedule ?? []).filter((d) => d.templateId === id).map((d) => WEEKDAY_NAMES[d.weekday]);

  return (
    <>
      <PageHeader title="القوالب" subtitle={templates ? `${templates.length} قالب` : undefined} />
      <Page>
        <section>
          <h2 className="mb-2 px-1 text-sm font-semibold text-muted">قوالبي</h2>
          {creating ? (
            <NewTemplateForm onDone={() => setCreating(false)} />
          ) : (
            <Button variant="primary" className="w-full text-lg" onClick={() => setCreating(true)}>
              <Icon name="plus" />
              قالب جديد
            </Button>
          )}

          {templates?.length === 0 && !creating && (
            <p className="mt-3 rounded-3xl border border-dashed border-line p-6 text-center leading-relaxed text-muted">
              القالب مجموعة تمارين مرتّبة (مثل PUSH). أنشئ قالباً وأضف إليه تمارين من «تماريني»، ثم سيُقترح تلقائياً في أيامه.
            </p>
          )}

          <ul className="mt-3 space-y-3">
            {templates?.map((t) => {
              const days = daysOf(t.id);
              return (
                <li key={t.id}>
                  <a
                    href={`#/templates/${t.id}`}
                    className="flex items-center gap-3 rounded-3xl border border-line bg-card p-4 active:bg-card-2"
                  >
                    <CategoryBadge plan={t.category} />
                    <div className="min-w-0 flex-1">
                      <bdi className="block truncate font-semibold">{t.name}</bdi>
                      <div className="truncate text-sm text-muted">
                        <span className="num">{counts.get(t.id) ?? 0} تمارين</span>
                        {days.length > 0 && ` · ${days.join('، ')}`}
                      </div>
                    </div>
                    <Icon name="chevron" className="text-muted" />
                  </a>
                </li>
              );
            })}
          </ul>
        </section>

        <section className="mt-8">
          <h2 className="mb-2 px-1 text-sm font-semibold text-muted">الجدول الأسبوعي</h2>
          <ul className="divide-y divide-line rounded-3xl border border-line bg-card">
            {schedule?.map((d) => (
              <ScheduleRow key={d.weekday} day={d} templates={templates ?? []} isToday={d.weekday === today} />
            ))}
          </ul>
          <p className="mt-2 px-1 text-xs leading-relaxed text-muted">
            يُقترح قالب اليوم تلقائياً في الشاشة الرئيسية حسب يوم الأسبوع على جهازك. يمكنك دائماً اختيار قالب آخر.
          </p>
        </section>
      </Page>
    </>
  );
}

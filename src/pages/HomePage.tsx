import { useState } from 'react';
import { workoutRepository as repo } from '../db/workoutRepository';
import { ValidationError } from '../db/errors';
import {
  useInProgressWorkouts,
  useLatestSummary,
  useSchedule,
  useTemplateCounts,
  useTemplates,
  useTodayWorkout,
} from '../hooks/useWorkoutData';
import { navigate } from '../hooks/useHashRoute';
import { CATEGORIES } from '../types';
import { CATEGORY_LABELS, localWeekday, resolveDay, WEEKDAY_NAMES } from '../domain/schedule';
import { formatDateLong, formatDateShort, todayKey } from '../utils/date';
import { isBackupOverdue } from '../utils/storage';
import { Page } from '../components/layout/Page';
import { Button } from '../components/common/Button';
import { Icon } from '../components/common/Icon';
import { Sheet } from '../components/common/Sheet';
import { CategoryBadge } from '../components/ppl/CategoryBadge';
import { WorkoutSummaryCard } from '../components/workout/WorkoutSummaryCard';

export function HomePage() {
  const today = useTodayWorkout();
  const latest = useLatestSummary();
  const schedule = useSchedule();
  const templates = useTemplates();
  const counts = useTemplateCounts();
  const open = useInProgressWorkouts();
  const [busy, setBusy] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const [chooseError, setChooseError] = useState<string | null>(null);

  const date = todayKey();
  const weekday = localWeekday();
  const day = schedule && templates ? resolveDay(weekday, schedule, templates) : null;
  const staleOpen = open.filter((w) => w.date < date);

  /**
   * Opens today's session. If one exists it is resumed as is (never duplicated);
   * otherwise it is created from `templateId`, or as a free workout when null.
   */
  const start = async (templateId: string | null) => {
    setBusy(true);
    try {
      const { workout } = await repo.startWorkout(date, templateId);
      navigate(`/workout/${workout.id}`);
    } finally {
      setBusy(false);
    }
  };

  /** From the template sheet: start today with it, or switch today's still-empty session to it. */
  const choose = async (templateId: string | null) => {
    setChooseError(null);
    try {
      if (today && today.templateId !== templateId) await repo.applyTemplate(today.id, templateId);
      setChoosing(false);
      await start(templateId);
    } catch (e) {
      setChooseError(e instanceof ValidationError ? e.message : 'تعذّر بدء التمرين');
    }
  };

  const suggested = day?.template ?? null;
  const isRest = day?.plan === 'REST';

  let title: string;
  let subtitle: string;
  if (today?.status === 'completed') {
    title = 'عرض تمرين اليوم';
    subtitle = `${today.templateNameSnapshot ?? 'تمرين حر'} · مكتمل ✓`;
  } else if (today) {
    title = 'متابعة تمرين اليوم';
    subtitle = today.templateNameSnapshot ? `${today.templateNameSnapshot} · أكمل من حيث توقفت` : 'أكمل التسجيل من حيث توقفت';
  } else if (suggested) {
    title = 'ابدأ التمرين';
    subtitle = `${suggested.name} · ${counts.get(suggested.id) ?? 0} تمارين`;
  } else {
    title = 'ابدأ التمرين';
    subtitle = 'تمرين حر: أضف التمارين بنفسك';
  }

  return (
    <>
      <header className="pt-safe">
        <div className="mx-auto max-w-xl px-4 pt-6">
          <h1 className="text-3xl font-extrabold tracking-tight" dir="ltr" style={{ textAlign: 'right' }}>
            Gym<span className="text-primary">Log</span>
          </h1>
          <p className="mt-1 text-muted">{formatDateLong(date)}</p>
        </div>
      </header>
      <Page>
        {day && (
          <section aria-label="خطة اليوم" className="mb-3 flex items-center gap-3 rounded-3xl border border-line bg-card p-4">
            <CategoryBadge plan={day.plan} />
            <div className="min-w-0 flex-1">
              <div className="text-sm text-muted">{WEEKDAY_NAMES[weekday]} · خطة اليوم</div>
              <div className="truncate font-semibold">
                {isRest ? (
                  'يوم راحة'
                ) : day.template ? (
                  <bdi>{day.template.name}</bdi>
                ) : (
                  `${CATEGORY_LABELS[day.plan]}: لا يوجد قالب بعد`
                )}
              </div>
            </div>
            {!isRest && !day.template && (
              <a href="#/templates" className="shrink-0 text-sm text-primary">
                إنشاء قالب
              </a>
            )}
          </section>
        )}

        {isRest && !today ? (
          <p className="rounded-3xl border border-dashed border-line p-5 text-center leading-relaxed text-muted">
            اليوم يوم راحة حسب جدولك. إن أردت التمرين، اختر قالباً أدناه.
          </p>
        ) : (
          <button
            onClick={() => void start(suggested?.id ?? null)}
            disabled={busy || !day}
            className="flex w-full items-center gap-4 rounded-3xl bg-primary p-5 text-start text-bg active:bg-primary-dim disabled:opacity-70"
          >
            <div className="flex size-14 shrink-0 items-center justify-center rounded-2xl bg-bg/15">
              <Icon name={today ? 'dumbbell' : 'plus'} size={28} />
            </div>
            <div className="min-w-0">
              <div className="text-xl font-bold">{title}</div>
              <div className="truncate text-sm opacity-80">{subtitle}</div>
            </div>
          </button>
        )}

        {today?.status !== 'completed' && (
          <Button className="mt-3 w-full" onClick={() => (setChooseError(null), setChoosing(true))}>
            <Icon name="layers" size={20} />
            اختيار قالب آخر
          </Button>
        )}

        {staleOpen.map((w) => (
          <a
            key={w.id}
            href={`#/workout/${w.id}`}
            className="mt-3 flex items-start gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-200"
          >
            <Icon name="alert" size={20} className="mt-0.5 shrink-0" />
            <span>
              تمرين غير مكتمل من {formatDateShort(w.date)}
              {w.templateNameSnapshot && (
                <>
                  {' '}
                  (<bdi>{w.templateNameSnapshot}</bdi>)
                </>
              )}
              . افتحه لإكماله أو إنهائه.
            </span>
          </a>
        ))}

        {latest && (
          <section className="mt-8">
            <h2 className="mb-3 text-sm font-semibold text-muted">آخر تمرين</h2>
            <WorkoutSummaryCard summary={latest} long />
          </section>
        )}

        {latest === null && (
          <p className="mt-8 rounded-3xl border border-dashed border-line p-6 text-center text-muted">
            لا توجد تمارين مسجّلة بعد. اضغط «ابدأ التمرين» لتسجيل أول جلسة.
          </p>
        )}

        <a
          href="#/history"
          className="mt-3 flex h-14 items-center justify-between rounded-2xl border border-line bg-card px-4 active:bg-card-2"
        >
          <span className="flex items-center gap-3">
            <Icon name="history" className="text-muted" />
            سجل التمارين
          </span>
          <Icon name="chevron" className="text-muted" />
        </a>

        {latest && isBackupOverdue() && (
          <a
            href="#/settings"
            className="mt-6 flex items-start gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-200"
          >
            <Icon name="alert" size={20} className="mt-0.5 shrink-0" />
            <span>لم تحفظ نسخة احتياطية مؤخراً. بياناتك محفوظة على هذا الجهاز فقط — صدّر نسخة احتياطية من الإعدادات.</span>
          </a>
        )}
      </Page>

      <Sheet open={choosing} title="اختر التمرين" onClose={() => setChoosing(false)}>
        {today && (
          <p className="mb-3 text-sm leading-relaxed text-muted">
            يمكن تغيير قالب تمرين اليوم ما دام لم تُسجَّل فيه أي مجموعة.
          </p>
        )}
        {chooseError && (
          <p role="alert" className="mb-3 rounded-2xl bg-danger/10 p-3 text-sm text-danger">
            {chooseError}
          </p>
        )}
        {CATEGORIES.map((c) => {
          const list = templates?.filter((t) => t.category === c) ?? [];
          if (!list.length) return null;
          return (
            <ul key={c} className="mb-2 space-y-1">
              {list.map((t) => (
                <li key={t.id}>
                  <button
                    onClick={() => void choose(t.id)}
                    className="flex min-h-14 w-full items-center gap-3 rounded-2xl px-2 text-start active:bg-card-2"
                  >
                    <CategoryBadge plan={t.category} />
                    <bdi className="min-w-0 flex-1 truncate font-semibold">{t.name}</bdi>
                    <span className="num text-sm text-muted">{counts.get(t.id) ?? 0} تمارين</span>
                    {t.id === suggested?.id && <span className="text-xs text-primary">مقترح</span>}
                  </button>
                </li>
              ))}
            </ul>
          );
        })}
        {templates?.length === 0 && (
          <p className="mb-3 text-sm text-muted">
            لا توجد قوالب بعد.{' '}
            <a href="#/templates" className="text-primary">
              أنشئ قالباً
            </a>
          </p>
        )}
        <button
          onClick={() => void choose(null)}
          className="flex min-h-14 w-full items-center gap-3 rounded-2xl border border-dashed border-line px-3 text-start active:bg-card-2"
        >
          <Icon name="plus" size={20} className="text-muted" />
          <span className="flex-1">تمرين حر بدون قالب</span>
        </button>
      </Sheet>
    </>
  );
}

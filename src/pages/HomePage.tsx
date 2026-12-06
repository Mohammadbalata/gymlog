import { useState } from 'react';
import { workoutRepository as repo } from '../db/workoutRepository';
import { useLatestSummary, useTodayWorkout } from '../hooks/useWorkoutData';
import { navigate } from '../hooks/useHashRoute';
import { formatDateLong, todayKey } from '../utils/date';
import { isBackupOverdue } from '../utils/storage';
import { Page } from '../components/layout/Page';
import { Icon } from '../components/common/Icon';
import { WorkoutSummaryCard } from '../components/workout/WorkoutSummaryCard';

export function HomePage() {
  const today = useTodayWorkout();
  const latest = useLatestSummary();
  const [busy, setBusy] = useState(false);

  // Reuses today's workout if one exists, so there is never a duplicate per day.
  const start = async () => {
    setBusy(true);
    try {
      const w = await repo.getOrCreateWorkoutForDate(todayKey());
      navigate(`/workout/${w.id}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <header className="pt-safe">
        <div className="mx-auto max-w-xl px-4 pt-6">
          <h1 className="text-3xl font-extrabold tracking-tight" dir="ltr" style={{ textAlign: 'right' }}>
            Gym<span className="text-primary">Log</span>
          </h1>
          <p className="mt-1 text-muted">{formatDateLong(todayKey())}</p>
        </div>
      </header>
      <Page>
        <button
          onClick={start}
          disabled={busy}
          className="flex w-full items-center gap-4 rounded-3xl bg-primary p-5 text-start text-bg active:bg-primary-dim disabled:opacity-70"
        >
          <div className="flex size-14 shrink-0 items-center justify-center rounded-2xl bg-bg/15">
            <Icon name={today ? 'dumbbell' : 'plus'} size={28} />
          </div>
          <div>
            <div className="text-xl font-bold">{today ? 'متابعة تمرين اليوم' : 'ابدأ التمرين'}</div>
            <div className="text-sm opacity-80">{today ? 'أكمل التسجيل من حيث توقفت' : 'سجّل تمارين اليوم'}</div>
          </div>
        </button>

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
    </>
  );
}

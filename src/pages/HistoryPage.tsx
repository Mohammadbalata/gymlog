import { useWorkoutSummaries } from '../hooks/useWorkoutData';
import { Page } from '../components/layout/Page';
import { PageHeader } from '../components/layout/PageHeader';
import { WorkoutSummaryCard } from '../components/workout/WorkoutSummaryCard';

export function HistoryPage() {
  const summaries = useWorkoutSummaries();
  return (
    <>
      <PageHeader title="السجل" subtitle={summaries ? `${summaries.length} جلسة` : undefined} />
      <Page>
        {summaries?.length === 0 && (
          <p className="rounded-3xl border border-dashed border-line p-6 text-center text-muted">لا توجد تمارين بعد.</p>
        )}
        <ul className="space-y-3">
          {summaries?.map((s) => (
            <li key={s.workout.id}>
              <WorkoutSummaryCard summary={s} />
            </li>
          ))}
        </ul>
      </Page>
    </>
  );
}

import type { WorkoutSummary } from '../../types';
import { formatDateLong, formatDateShort } from '../../utils/date';
import { Icon } from '../common/Icon';
import { CategoryBadge } from '../ppl/CategoryBadge';

export function WorkoutSummaryCard({ summary, long }: { summary: WorkoutSummary; long?: boolean }) {
  const { workout, exerciseCount, setCount } = summary;
  return (
    <a
      href={`#/workout/${workout.id}`}
      className="flex items-center gap-3 rounded-3xl border border-line bg-card p-4 active:bg-card-2"
    >
      <div className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary">
        <Icon name="dumbbell" />
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="truncate font-semibold">{long ? formatDateLong(workout.date) : formatDateShort(workout.date)}</span>
          {workout.categorySnapshot && <CategoryBadge plan={workout.categorySnapshot} />}
          {workout.status === 'in_progress' && (
            <span className="shrink-0 rounded-full bg-amber-500/15 px-2 py-0.5 text-xs text-amber-300">غير مكتمل</span>
          )}
        </div>
        {workout.templateNameSnapshot && <bdi className="block truncate text-sm text-fg/80">{workout.templateNameSnapshot}</bdi>}
        <div className="num text-sm text-muted">
          التمارين: {exerciseCount} · المجموعات: {setCount}
        </div>
      </div>
      <Icon name="chevron" className="text-muted" />
    </a>
  );
}

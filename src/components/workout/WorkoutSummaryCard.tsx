import type { WorkoutSummary } from '../../types';
import { formatDateLong, formatDateShort } from '../../utils/date';
import { Icon } from '../common/Icon';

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
        <div className="truncate font-semibold">{long ? formatDateLong(workout.date) : formatDateShort(workout.date)}</div>
        <div className="num text-sm text-muted">
          التمارين: {exerciseCount} · المجموعات: {setCount}
        </div>
      </div>
      <Icon name="chevron" className="text-muted" />
    </a>
  );
}

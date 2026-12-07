import type { PreviousPerformance } from '../../types';
import { formatWeight } from '../../utils/validation';
import { formatDateShort } from '../../utils/date';

/**
 * Read-only "last time" panel: every set from the most recent completed session
 * with this exercise. It never writes into the current workout.
 */
export function PreviousPerformanceHint({ previous }: { previous: PreviousPerformance | null | undefined }) {
  if (previous === undefined) return <div className="mt-1 h-5" aria-hidden="true" />; // loading: keep layout stable
  if (previous === null) {
    return <p className="mt-1 px-2 text-sm text-muted/80">لا يوجد أداء سابق</p>;
  }
  return (
    <div className="mt-2 rounded-2xl bg-bg/60 px-3 py-2" aria-label="الأداء السابق">
      <div className="flex items-baseline justify-between gap-2 text-xs text-muted">
        <span>آخر مرة · {formatDateShort(previous.date)}</span>
        <span>كغ × تكرار</span>
      </div>
      <ol className="mt-1.5 flex flex-wrap gap-1.5 text-sm">
        {previous.sets.map((s) => (
          <li key={s.id} className="num flex items-center gap-1.5 rounded-lg bg-card-2 px-2 py-0.5">
            <span className="text-xs text-muted">{s.setNumber}</span>
            <span dir="ltr">
              {formatWeight(s.weight)}×{s.reps}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}

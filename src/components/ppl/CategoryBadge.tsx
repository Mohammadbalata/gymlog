import type { DayPlan } from '../../types';
import { CATEGORY_LABELS } from '../../domain/schedule';

const STYLES: Record<DayPlan, string> = {
  PUSH: 'bg-sky-500/15 text-sky-300',
  PULL: 'bg-violet-500/15 text-violet-300',
  LEGS: 'bg-amber-500/15 text-amber-300',
  REST: 'bg-card-2 text-muted',
};

/** Small pill: "PUSH" style for training days, Arabic "راحة" for rest. */
export function CategoryBadge({ plan, className = '' }: { plan: DayPlan; className?: string }) {
  return (
    <span
      className={`inline-flex h-6 shrink-0 items-center rounded-full px-2.5 text-xs font-bold tracking-wide ${STYLES[plan]} ${className}`}
      title={CATEGORY_LABELS[plan]}
    >
      {plan === 'REST' ? CATEGORY_LABELS.REST : <span dir="ltr">{plan}</span>}
    </span>
  );
}

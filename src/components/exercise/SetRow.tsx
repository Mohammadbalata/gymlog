import { memo } from 'react';
import type { ExerciseSet } from '../../types';
import { workoutRepository as repo } from '../../db/workoutRepository';
import { useAutosaveField } from '../../hooks/useAutosaveField';
import { formatWeight, parseReps, parseWeight } from '../../utils/validation';
import { Icon } from '../common/Icon';
import { NumberField } from './NumberField';

const formatReps = (n: number) => String(n);

/**
 * One saved set. Every valid value is saved as it is typed; an invalid value is
 * shown in red, never written, and reverts to the stored value on blur.
 */
export const SetRow = memo(function SetRow({ set }: { set: ExerciseSet }) {
  const weight = useAutosaveField(set.weight, parseWeight, formatWeight, (n) => void repo.updateSet(set.id, { weight: n }));
  const reps = useAutosaveField(set.reps, parseReps, formatReps, (n) => void repo.updateSet(set.id, { reps: n }));

  return (
    <div className="grid grid-cols-[2.5rem_1fr_1fr_2.75rem] items-center gap-2">
      <span className="num text-center text-base font-semibold text-muted">{set.setNumber}</span>
      <NumberField label={`وزن المجموعة ${set.setNumber}`} decimal {...weight} />
      <NumberField label={`تكرارات المجموعة ${set.setNumber}`} {...reps} />
      <button
        onClick={() => void repo.deleteSet(set.id)}
        aria-label={`حذف المجموعة ${set.setNumber}`}
        className="flex size-11 items-center justify-center rounded-full text-muted active:bg-danger/15 active:text-danger"
      >
        <Icon name="close" size={20} />
      </button>
    </div>
  );
});

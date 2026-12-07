import { useEffect, useRef, useState } from 'react';
import { parseReps, parseWeight } from '../../utils/validation';
import { Icon } from '../common/Icon';
import { NumberField } from './NumberField';

interface Props {
  setNumber: number;
  /** Last time's values for this set, shown as placeholders only. */
  hint?: { weight: string; reps: string };
  onSave: (weight: number, reps: number) => Promise<void>;
  onCancel: () => void;
}

/** Entry row for a new set: saved only once both values are valid. */
export function DraftSetRow({ setNumber, hint, onSave, onCancel }: Props) {
  const [weight, setWeight] = useState('');
  const [reps, setReps] = useState('');
  const [touched, setTouched] = useState(false);
  const weightRef = useRef<HTMLInputElement>(null);
  const repsRef = useRef<HTMLInputElement>(null);

  useEffect(() => weightRef.current?.focus(), []);

  const w = parseWeight(weight);
  const r = parseReps(reps);
  const valid = w !== null && r !== null;

  const save = () => {
    setTouched(true);
    if (valid) void onSave(w, r);
  };

  return (
    <div className="grid grid-cols-[2.5rem_1fr_1fr_2.75rem] items-center gap-2">
      <span className="num text-center text-base font-semibold text-primary">{setNumber}</span>
      <NumberField
        ref={weightRef}
        label="الوزن"
        decimal
        placeholder={hint?.weight}
        value={weight}
        invalid={touched && w === null}
        onChange={setWeight}
        onEnter={() => repsRef.current?.focus()}
      />
      <NumberField
        ref={repsRef}
        label="التكرارات"
        placeholder={hint?.reps}
        value={reps}
        invalid={touched && r === null}
        onChange={setReps}
        onEnter={save}
      />
      {valid ? (
        <button
          onClick={save}
          aria-label="حفظ المجموعة"
          className="flex size-11 items-center justify-center rounded-full bg-primary text-bg active:bg-primary-dim"
        >
          <Icon name="check" size={20} />
        </button>
      ) : (
        <button
          onClick={onCancel}
          aria-label="إلغاء"
          className="flex size-11 items-center justify-center rounded-full text-muted active:bg-card-2"
        >
          <Icon name="close" size={20} />
        </button>
      )}
    </div>
  );
}

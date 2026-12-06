import { useId, useState, type FormEvent } from 'react';
import { useExerciseNameSuggestions } from '../../hooks/useWorkoutData';
import { cleanExerciseName } from '../../utils/validation';
import { Button } from '../common/Button';
import { Icon } from '../common/Icon';

interface Props {
  onAdd: (name: string) => Promise<void>;
}

/** Free-text exercise name; earlier names are offered as suggestions only. */
export function AddExerciseForm({ onAdd }: Props) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const listId = useId();
  const suggestions = useExerciseNameSuggestions();

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const clean = cleanExerciseName(name);
    if (!clean) return setError(true);
    setBusy(true);
    try {
      await onAdd(clean);
      setName('');
      setOpen(false);
    } finally {
      setBusy(false);
    }
  };

  if (!open) {
    return (
      <Button variant="primary" className="w-full text-lg" onClick={() => setOpen(true)}>
        <Icon name="plus" />
        إضافة تمرين
      </Button>
    );
  }

  return (
    <form onSubmit={submit} className="rounded-3xl border border-primary/40 bg-card p-4">
      <label htmlFor={`${listId}-input`} className="text-sm text-muted">
        اسم التمرين
      </label>
      <input
        id={`${listId}-input`}
        autoFocus
        dir="auto"
        list={listId}
        value={name}
        enterKeyHint="done"
        autoComplete="off"
        placeholder="مثال: بنش برس / Bench Press"
        onChange={(e) => {
          setName(e.target.value);
          setError(false);
        }}
        className={`mt-2 h-12 w-full rounded-xl border bg-bg px-3 text-lg outline-none ${
          error ? 'border-danger' : 'border-line focus:border-primary'
        }`}
      />
      <datalist id={listId}>
        {suggestions.map((s) => (
          <option key={s} value={s} />
        ))}
      </datalist>
      {error && <p className="mt-2 text-sm text-danger">اسم التمرين مطلوب</p>}
      <div className="mt-3 grid grid-cols-2 gap-3">
        <Button onClick={() => setOpen(false)}>إلغاء</Button>
        <Button type="submit" variant="primary" disabled={busy}>
          إضافة
        </Button>
      </div>
    </form>
  );
}

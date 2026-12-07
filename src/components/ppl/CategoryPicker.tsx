import { CATEGORIES, type Category } from '../../types';
import { CATEGORY_LABELS } from '../../domain/schedule';

/** Three-way segmented control for PUSH / PULL / LEGS. */
export function CategoryPicker({
  value,
  onChange,
  label = 'التصنيف',
}: {
  value: Category | null;
  onChange: (c: Category) => void;
  label?: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="grid grid-cols-3 gap-2">
      {CATEGORIES.map((c) => {
        const on = value === c;
        return (
          <button
            key={c}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(c)}
            className={`flex h-12 flex-col items-center justify-center rounded-xl border text-sm leading-tight transition-colors ${
              on ? 'border-primary bg-primary/10 text-primary' : 'border-line bg-bg text-muted active:bg-card-2'
            }`}
          >
            <span dir="ltr" className="font-bold">
              {c}
            </span>
            <span className="text-[11px] opacity-80">{CATEGORY_LABELS[c]}</span>
          </button>
        );
      })}
    </div>
  );
}

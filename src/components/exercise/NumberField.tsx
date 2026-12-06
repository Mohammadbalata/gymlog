import { forwardRef, type KeyboardEvent } from 'react';

interface Props {
  value: string;
  invalid?: boolean;
  label: string;
  decimal?: boolean;
  onChange: (value: string) => void;
  onBlur?: () => void;
  onFocus?: () => void;
  onEnter?: () => void;
}

/**
 * Text input with a numeric keypad. A plain text input avoids the quirks of
 * <input type="number"> on iOS (comma decimals, silent empty values, scroll-to-change).
 */
export const NumberField = forwardRef<HTMLInputElement, Props>(function NumberField(
  { value, invalid, label, decimal, onChange, onBlur, onFocus, onEnter },
  ref,
) {
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      onEnter?.();
    }
  };
  return (
    <input
      ref={ref}
      type="text"
      inputMode={decimal ? 'decimal' : 'numeric'}
      enterKeyHint="next"
      autoComplete="off"
      dir="ltr"
      aria-label={label}
      aria-invalid={invalid || undefined}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      onBlur={onBlur}
      onKeyDown={onKeyDown}
      onFocus={(e) => {
        onFocus?.();
        e.currentTarget.select();
      }}
      className={`num h-12 w-full min-w-0 rounded-xl border bg-bg text-center text-lg font-semibold outline-none transition-colors ${
        invalid ? 'border-danger text-danger' : 'border-line focus:border-primary'
      }`}
    />
  );
});

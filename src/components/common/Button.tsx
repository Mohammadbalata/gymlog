import type { ComponentProps } from 'react';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';

const VARIANTS: Record<Variant, string> = {
  primary: 'bg-primary text-bg font-semibold active:bg-primary-dim',
  secondary: 'bg-card-2 text-fg border border-line active:bg-line',
  ghost: 'text-muted active:bg-card-2',
  danger: 'bg-danger/10 text-danger border border-danger/30 active:bg-danger/20',
};

export function Button({
  variant = 'secondary',
  className = '',
  type = 'button',
  ...rest
}: ComponentProps<'button'> & { variant?: Variant }) {
  return (
    <button
      type={type}
      className={`inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl px-4 transition-colors disabled:opacity-40 ${VARIANTS[variant]} ${className}`}
      {...rest}
    />
  );
}

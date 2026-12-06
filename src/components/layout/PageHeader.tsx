import type { ReactNode } from 'react';
import { Icon } from '../common/Icon';

interface Props {
  title: ReactNode;
  subtitle?: ReactNode;
  onBack?: () => void;
  actions?: ReactNode;
}

export function PageHeader({ title, subtitle, onBack, actions }: Props) {
  return (
    <header className="sticky top-0 z-30 border-b border-line/60 bg-bg/95 pt-safe backdrop-blur">
      <div className="mx-auto flex min-h-16 max-w-xl items-center gap-2 px-4 py-2">
        {onBack && (
          <button
            onClick={onBack}
            aria-label="رجوع"
            className="-ms-2 flex size-11 shrink-0 items-center justify-center rounded-full text-fg active:bg-card-2"
          >
            <Icon name="back" />
          </button>
        )}
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-xl font-bold">{title}</h1>
          {subtitle && <div className="truncate text-sm text-muted">{subtitle}</div>}
        </div>
        {actions}
      </div>
    </header>
  );
}

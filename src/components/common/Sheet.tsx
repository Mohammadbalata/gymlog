import { useEffect, useId, type ReactNode } from 'react';
import { Icon } from './Icon';

interface Props {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
}

/** Bottom sheet dialog, styled like ConfirmDialog. Sits above the bottom nav (z-50). */
export function Sheet({ open, title, onClose, children }: Props) {
  const titleId = useId();
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-4 pb-safe sm:items-center" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="mb-4 flex max-h-[85dvh] w-full max-w-md flex-col rounded-3xl border border-line bg-card"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 p-5 pb-3">
          <h2 id={titleId} className="min-w-0 flex-1 truncate text-lg font-bold">
            {title}
          </h2>
          <button
            onClick={onClose}
            aria-label="إغلاق"
            className="-me-2 flex size-11 shrink-0 items-center justify-center rounded-full text-muted active:bg-card-2"
          >
            <Icon name="close" size={20} />
          </button>
        </div>
        <div className="overflow-y-auto overscroll-contain px-5 pb-5">{children}</div>
      </div>
    </div>
  );
}

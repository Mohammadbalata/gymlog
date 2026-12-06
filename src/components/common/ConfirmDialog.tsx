import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Button } from './Button';

interface Props {
  open: boolean;
  title: string;
  message?: ReactNode;
  confirmLabel: string;
  danger?: boolean;
  /** If set, the user must type this exact word to enable the confirm button. */
  requireText?: string;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel,
  danger,
  requireText,
  busy,
  onConfirm,
  onCancel,
}: Props) {
  const [typed, setTyped] = useState('');
  const titleId = useId();
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    setTyped('');
    if (!requireText) cancelRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onCancel();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, requireText, onCancel]);

  if (!open) return null;
  const blocked = !!requireText && typed.trim() !== requireText;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-4 pb-safe sm:items-center" onClick={onCancel}>
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="mb-4 w-full max-w-md rounded-3xl border border-line bg-card p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id={titleId} className="text-lg font-bold">
          {title}
        </h2>
        {message && <div className="mt-2 text-[15px] leading-relaxed text-muted">{message}</div>}
        {requireText && (
          <label className="mt-4 block text-sm text-muted">
            اكتب «{requireText}» للتأكيد
            <input
              autoFocus
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              className="mt-2 h-12 w-full rounded-xl border border-line bg-bg px-3 text-fg outline-none focus:border-danger"
            />
          </label>
        )}
        <div className="mt-5 grid grid-cols-2 gap-3">
          <Button ref={cancelRef} onClick={onCancel} disabled={busy}>
            إلغاء
          </Button>
          <Button variant={danger ? 'danger' : 'primary'} onClick={onConfirm} disabled={blocked || busy}>
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}

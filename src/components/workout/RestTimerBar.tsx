import { useEffect, useRef, useState } from 'react';
import { adjustRest, remainingSeconds, signalRestEnd, stopRest, useRestState } from '../../utils/restTimer';
import { useKeyboardOpen } from '../layout/BottomNav';
import { Icon } from '../common/Icon';

/** How long "rest over" stays on screen before the bar hides itself. */
const ENDED_VISIBLE_MS = 8000;

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

/**
 * Hidden while the on-screen keyboard is up. It comes back a moment after the keyboard
 * closes: the tap that closed it may be on a button where the bar appears, and showing
 * the bar at once would take that tap.
 */
function useHiddenForKeyboard() {
  const keyboardOpen = useKeyboardOpen();
  const [hidden, setHidden] = useState(keyboardOpen);
  useEffect(() => {
    if (keyboardOpen) return setHidden(true);
    const id = setTimeout(() => setHidden(false), 400);
    return () => clearTimeout(id);
  }, [keyboardOpen]);
  return hidden;
}

/**
 * Floating rest countdown above the bottom nav, on every page. Rendered once in App.
 * While it shows, pages get extra bottom padding (--rest-h) so it never covers content.
 */
export function RestTimerBar() {
  const rest = useRestState();
  const [now, setNow] = useState(Date.now);
  const signaled = useRef<number | null>(null);
  const hidden = useHiddenForKeyboard();

  useEffect(() => {
    if (!rest) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, [rest]);

  const left = rest ? remainingSeconds(rest, now) : 0;
  const ended = !!rest && left === 0;

  useEffect(() => {
    if (!rest || !ended) return;
    const since = now - rest.endAt;
    if (since > ENDED_VISIBLE_MS) return stopRest(); // ended long ago (app was closed)
    if (signaled.current !== rest.endAt) {
      signaled.current = rest.endAt;
      signalRestEnd();
    }
  }, [rest, ended, now]);

  const visible = !!rest && !hidden;
  useEffect(() => {
    document.documentElement.style.setProperty('--rest-h', visible ? '4.75rem' : '0px');
  }, [visible]);

  if (!rest) return null;
  const progress = ended ? 1 : 1 - left / rest.total;

  return (
    <div
      role="timer"
      aria-label="مؤقت الراحة"
      className={`fixed inset-x-0 z-40 px-3 ${hidden ? 'invisible' : ''}`}
      style={{ bottom: 'calc(var(--nav-total) + 0.5rem)' }}
    >
      <div
        className={`relative mx-auto flex h-16 max-w-xl items-center gap-2 overflow-hidden rounded-2xl border px-2 shadow-2xl backdrop-blur ${
          ended ? 'border-primary bg-primary/20' : 'border-line bg-card/95'
        }`}
      >
        <div className="absolute inset-x-0 bottom-0 h-1 bg-line/60" aria-hidden="true">
          <div className="h-full bg-primary transition-[width] duration-300 ease-linear" style={{ width: `${progress * 100}%` }} />
        </div>

        {ended ? (
          <p className="flex-1 ps-2 text-lg font-bold text-primary" aria-live="assertive">
            انتهت الراحة 💪 للمجموعة التالية
          </p>
        ) : (
          <>
            <button
              onClick={() => adjustRest(-15)}
              aria-label="إنقاص 15 ثانية"
              className="num h-11 w-14 shrink-0 rounded-xl bg-card-2 text-sm font-semibold active:bg-line"
            >
              <span dir="ltr">−15</span>
            </button>
            <div className="flex flex-1 flex-col items-center leading-tight">
              <span className="text-xs text-muted">راحة</span>
              <span className="num text-2xl font-bold" aria-live="off">
                {mmss(left)}
              </span>
            </div>
            <button
              onClick={() => adjustRest(15)}
              aria-label="إضافة 15 ثانية"
              className="num h-11 w-14 shrink-0 rounded-xl bg-card-2 text-sm font-semibold active:bg-line"
            >
              <span dir="ltr">+15</span>
            </button>
          </>
        )}
        <button
          onClick={stopRest}
          aria-label={ended ? 'إغلاق' : 'تخطي الراحة'}
          className="flex size-11 shrink-0 items-center justify-center rounded-full text-muted active:bg-card-2"
        >
          <Icon name="close" size={20} />
        </button>
      </div>
    </div>
  );
}

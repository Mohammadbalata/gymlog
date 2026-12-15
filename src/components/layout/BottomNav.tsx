import { useEffect, useState } from 'react';
import { Icon, type IconName } from '../common/Icon';
import type { Route } from '../../hooks/useHashRoute';

const ITEMS: { path: string; label: string; icon: IconName; match: Route['name'][] }[] = [
  { path: '/', label: 'الرئيسية', icon: 'home', match: ['home', 'workout'] },
  { path: '/history', label: 'السجل', icon: 'history', match: ['history'] },
  { path: '/exercises', label: 'تماريني', icon: 'list', match: ['exercises'] },
  { path: '/templates', label: 'القوالب', icon: 'layers', match: ['templates', 'template'] },
  { path: '/settings', label: 'الإعدادات', icon: 'settings', match: ['settings'] },
];

const isTextEntry = (el: Element | null) =>
  el instanceof HTMLTextAreaElement ||
  el instanceof HTMLSelectElement ||
  (el instanceof HTMLInputElement && !['button', 'checkbox', 'radio', 'file', 'submit', 'date'].includes(el.type));

/**
 * True while a text field has focus on a touch device, i.e. while the on-screen
 * keyboard is up. iOS keeps fixed elements over the keyboard area, so the nav would
 * otherwise cover the field being typed in.
 */
export function useKeyboardOpen() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const coarse = window.matchMedia('(pointer: coarse)');
    const update = () => setOpen(coarse.matches && isTextEntry(document.activeElement));
    // focusout fires before focus moves on; wait a tick so field-to-field moves don't flicker.
    const onOut = () => setTimeout(update, 0);
    document.addEventListener('focusin', update);
    document.addEventListener('focusout', onOut);
    return () => {
      document.removeEventListener('focusin', update);
      document.removeEventListener('focusout', onOut);
    };
  }, []);
  return open;
}

/**
 * Fixed to the bottom of the viewport on every route (rendered once in App, outside
 * the page content). Pages reserve room for it with the `pb-nav` utility.
 */
export function BottomNav({ route }: { route: Route }) {
  const keyboardOpen = useKeyboardOpen();
  return (
    <nav
      className={`fixed inset-x-0 bottom-0 z-40 border-t border-line bg-bg/95 pb-safe backdrop-blur [transform:translateZ(0)] ${
        keyboardOpen ? 'invisible' : ''
      }`}
      aria-label="التنقل"
    >
      <ul className="h-nav mx-auto grid max-w-xl grid-cols-5">
        {ITEMS.map((item) => {
          const active = item.match.includes(route.name);
          return (
            <li key={item.path}>
              <a
                href={`#${item.path}`}
                aria-current={active ? 'page' : undefined}
                className={`flex h-full flex-col items-center justify-center gap-1 text-xs ${active ? 'text-primary' : 'text-muted'}`}
              >
                <Icon name={item.icon} size={24} />
                {item.label}
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

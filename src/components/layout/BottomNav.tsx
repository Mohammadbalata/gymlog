import { Icon, type IconName } from '../common/Icon';
import type { Route } from '../../hooks/useHashRoute';

const ITEMS: { path: string; label: string; icon: IconName; match: Route['name'][] }[] = [
  { path: '/', label: 'الرئيسية', icon: 'home', match: ['home', 'workout'] },
  { path: '/history', label: 'السجل', icon: 'history', match: ['history'] },
  { path: '/settings', label: 'الإعدادات', icon: 'settings', match: ['settings'] },
];

export function BottomNav({ route }: { route: Route }) {
  return (
    <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-bg/95 pb-safe backdrop-blur" aria-label="التنقل">
      <ul className="mx-auto grid h-16 max-w-xl grid-cols-3">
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

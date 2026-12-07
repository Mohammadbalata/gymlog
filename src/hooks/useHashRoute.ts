import { useSyncExternalStore } from 'react';

/**
 * Minimal hash router. Hash URLs never hit the server, so every route
 * works offline from the cached index.html with no rewrite rules.
 */
export type Route =
  | { name: 'home' }
  | { name: 'history' }
  | { name: 'settings' }
  | { name: 'exercises' }
  | { name: 'templates' }
  | { name: 'template'; id: string }
  | { name: 'workout'; id: string };

function parse(hash: string): Route {
  const path = hash.replace(/^#/, '') || '/';
  const m = path.match(/^\/workout\/([\w-]+)$/);
  if (m) return { name: 'workout', id: m[1]! };
  const t = path.match(/^\/templates\/([\w-]+)$/);
  if (t) return { name: 'template', id: t[1]! };
  if (path === '/history') return { name: 'history' };
  if (path === '/exercises') return { name: 'exercises' };
  if (path === '/templates') return { name: 'templates' };
  if (path === '/settings') return { name: 'settings' };
  return { name: 'home' };
}

const subscribe = (cb: () => void) => {
  window.addEventListener('hashchange', cb);
  return () => window.removeEventListener('hashchange', cb);
};
const getHash = () => window.location.hash;

export function useHashRoute(): Route {
  const hash = useSyncExternalStore(subscribe, getHash);
  return parse(hash);
}

export function navigate(path: string): void {
  window.location.hash = path;
  window.scrollTo(0, 0);
}

export function goBack(fallback = '/'): void {
  if (window.history.length > 1) window.history.back();
  else navigate(fallback);
}

import type { ReactNode } from 'react';

export function Page({ children }: { children: ReactNode }) {
  return <main className="mx-auto max-w-xl px-4 pt-4 pb-nav">{children}</main>;
}

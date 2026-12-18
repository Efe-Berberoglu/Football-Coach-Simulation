/** Hash routes ("#/player/p_12"), so the browser's and Android's back button work. */

import { useSyncExternalStore } from 'react';

export const ROUTES = [
  'home', 'squad', 'lineup', 'transfers', 'club', 'youth', 'player', 'table', 'fixtures', 'match', 'live', 'inbox', 'season', 'saves', 'settings', 'new',
] as const;
export type RouteName = (typeof ROUTES)[number];
export interface Route { name: RouteName; id?: string }

export function parseHash(hash: string): Route {
  const [name = '', id] = hash.replace(/^#?\/?/, '').split('/');
  const known = ROUTES.find((r) => r === name);
  if (!known) return { name: 'home' };
  return id ? { name: known, id: decodeURIComponent(id) } : { name: known };
}

export const href = (name: RouteName, id?: string): string => `#/${name}${id ? `/${encodeURIComponent(id)}` : ''}`;

export function go(name: RouteName, id?: string): void {
  window.location.hash = href(name, id);
}

const subscribe = (onChange: () => void) => {
  window.addEventListener('hashchange', onChange);
  return () => window.removeEventListener('hashchange', onChange);
};

export function useRoute(): Route {
  return parseHash(useSyncExternalStore(subscribe, () => window.location.hash));
}

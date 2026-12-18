/** The UI's link to the worker: the API proxy, a query hook and the actions that change the game. */

import { wrap } from 'comlink';
import type { Remote } from 'comlink';
import { useEffect, useState } from 'react';
import { create } from 'zustand';
import type { Command, Msg } from '../../core/types';
import type { GameApi } from '../../worker/views';
import { usePrefs } from './prefs';
import { go, parseHash } from './router';

export type Api = Remote<GameApi>;

let proxy: Api | undefined;
export function api(): Api {
  proxy ??= wrap<GameApi>(new Worker(new URL('../../worker/game.worker.ts', import.meta.url), { type: 'module' }));
  return proxy;
}

interface GameStore {
  /** True once a club is being managed; otherwise the start menu shows. */
  playing: boolean;
  /** Grows after every change so that queries reload. */
  version: number;
  busy: boolean;
  toast?: { text: Msg; bad: boolean } | undefined;
}

export const useGame = create<GameStore>()(() => ({ playing: false, version: 0, busy: false }));

export const refresh = () => useGame.setState((s) => ({ version: s.version + 1 }));
export const notify = (text: Msg, bad = false) => useGame.setState({ toast: { text, bad } });

/** Worker errors carry an i18n key as message when the player can do something about them. */
export function errorText(e: unknown): Msg {
  const message = e instanceof Error ? e.message : '';
  return { key: message.startsWith('error.') ? message : 'error.unexpected' };
}

/** Runs one action at a time, shows errors as a toast and reloads the queries. */
export async function run<T>(action: (game: Api) => Promise<T>): Promise<T | undefined> {
  if (useGame.getState().busy) return undefined;
  useGame.setState({ busy: true, toast: undefined });
  try {
    return await action(api());
  } catch (e) {
    console.error(e);
    notify(errorText(e), true);
    return undefined;
  } finally {
    useGame.setState({ busy: false });
    refresh();
  }
}

/** Sends a command. Returns true when the game accepted it. */
export async function act(cmd: Command): Promise<boolean> {
  const result = await run((g) => g.apply(cmd));
  if (result?.error) notify(result.error, true);
  return result?.ok ?? false;
}

/** Call after a club was chosen or a save was loaded. */
export async function enterGame(): Promise<void> {
  await run((g) => g.updateSettings({ lang: usePrefs.getState().lang }));
  useGame.setState({ playing: true });
  go('home');
}

/** True on the page of this match, where "Continue" plays it. */
export const isOpenMatch = (id: string | undefined): boolean => {
  const route = parseHash(window.location.hash);
  return route.name === 'match' && id !== undefined && route.id === id;
};

/** "Continue": opens today's match, starts it when it is already open, or moves on to the next event. */
export async function continueGame(): Promise<void> {
  const next = await run(async (g) => {
    const { next, seasonId, settings } = await g.home();
    if (next?.isToday) {
      if (isOpenMatch(next.id)) {
        if (settings.matchView !== 'resultOnly') return { kind: 'live' as const, refId: next.id };
        await g.playMatch(next.id);
      }
      return { kind: 'userMatch' as const, refId: next.id };
    }
    const { stop } = await g.advance('nextStop');
    return stop.kind === 'seasonEnd' ? { kind: stop.kind, refId: String(seasonId) } : stop;
  });
  if (!next) return;
  if (next.kind === 'live') go('live', next.refId);
  else if (next.kind === 'userMatch' && next.refId) go('match', next.refId);
  else if (next.kind === 'seasonEnd' && next.refId) go('season', next.refId);
  // Decisions and news that stopped Continue are read in the inbox.
  else if (next.kind === 'decision' || next.kind === 'news' || next.kind === 'transferEvent' || next.kind === 'jobOffer' || next.kind === 'sacked') go('inbox');
  else go('home');
}

/** Loads a view model and reloads it after every change. `data` keeps the last value meanwhile. */
export function useQuery<T>(load: (game: Api) => Promise<T>, key = ''): { data: T | undefined; failed: boolean } {
  const version = useGame((s) => s.version);
  const [result, setResult] = useState<{ key: string; data?: T; failed: boolean }>({ key, failed: false });
  useEffect(() => {
    let current = true;
    load(api()).then(
      (data) => { if (current) setResult({ key, data, failed: false }); },
      (e: unknown) => { console.error(e); if (current) setResult({ key, failed: true }); },
    );
    return () => { current = false; };
    // `key` stands for everything `load` depends on.
  }, [key, version]);
  return result.key === key ? { data: result.data, failed: result.failed } : { data: undefined, failed: false };
}

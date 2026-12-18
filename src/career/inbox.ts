/** Inbox helper. Texts live under "inbox.<key>.title" and "inbox.<key>.body" in the language files. */

import type { GameState, Id, InboxItem, Msg } from '../core/types';
import { nextId } from '../world/generate';

const MAX_ITEMS = 200;

export function pushInbox(
  state: GameState,
  category: InboxItem['category'],
  key: string,
  params: Msg['params'] = {},
  refs: InboxItem['refs'] = [],
): Id {
  const id = nextId(state, 'm');
  state.inbox.push({
    id, date: state.date, category, read: false, refs,
    title: { key: `inbox.${key}.title`, params },
    body: { key: `inbox.${key}.body`, params },
  });
  if (state.inbox.length > MAX_ITEMS) state.inbox.splice(0, state.inbox.length - MAX_ITEMS);
  return id;
}

export function playerName(state: GameState, id: Id): string {
  const p = state.players[id];
  return p ? (p.knownAs ?? `${p.firstName} ${p.lastName}`) : '?';
}

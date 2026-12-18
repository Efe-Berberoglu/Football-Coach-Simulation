/**
 * Morale of the user's players, always with its reasons: playing time against the squad role over
 * the last ten matches, results, contract, wage, promises and talks. Morale drifts each Monday
 * toward what the reasons add up to. Long unhappiness, never a happy regular, can end in a transfer
 * request (GDD "Squad and morale"). AI players keep the simple drift.
 */

import type { GameState, Id, Player, PlayerTalkTopic, SquadRole } from '../core/types';
import { overall } from '../engine/ratings';
import { pushInbox, playerName } from './inbox';
import { fairWage } from './valuation';

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Share of minutes each role expects over the last ten matches. */
export const ROLE_MINUTES: Readonly<Record<SquadRole, number>> = {
  star: 0.85, important: 0.7, rotation: 0.45, backup: 0.2, prospect: 0.15,
};
export const WINDOW = 10;
const BASE = 55;
const TALK_COOLDOWN = 7;
const PROMISE_DAYS = 60;
/** Morale below LOW for this many days can lead to a transfer request. */
export const LOW = 38;
export const REQUEST_DAYS = { off: Infinity, rare: 120, realistic: 60 } as const;

export interface MoraleReason {
  /** Key under morale.reason.* */
  key: string;
  delta: number;
  params?: Record<string, string | number>;
}

const clubOf = (state: GameState, p: Player) => (p.contract ? state.clubs[p.contract.clubId] : undefined);

/** Minutes share over the window; undefined until he has been around for three matches. */
export function playingShare(p: Player): { share: number; played: number; of: number } | undefined {
  const r = p.recentMinutes ?? [];
  if (r.length < 3) return undefined;
  return { share: r.reduce((s, m) => s + m, 0) / (r.length * 90), played: r.filter((m) => m > 0).length, of: r.length };
}

/** Club results of the last five league or cup matches, newest last: 1 win, 0 draw, -1 loss. */
function recentResults(state: GameState, clubId: Id): number[] {
  const out: number[] = [];
  const fixtures = Object.values(state.fixtures)
    .filter((f) => f.result && (f.homeId === clubId || f.awayId === clubId) && f.date <= state.date)
    .sort((a, b) => a.date - b.date)
    .slice(-5);
  for (const f of fixtures) {
    const r = f.result!;
    const mine = f.homeId === clubId ? r.homeGoals - r.awayGoals : r.awayGoals - r.homeGoals;
    out.push(Math.sign(mine));
  }
  return out;
}

/**
 * Every reason, with its size; the target morale is BASE plus their sum.
 * `clubResults` lets a caller that rates a whole squad pass recentResults() once instead of per player.
 */
export function moraleReasons(state: GameState, p: Player, clubResults?: readonly number[]): MoraleReason[] {
  const reasons: MoraleReason[] = [];
  const club = clubOf(state, p);
  if (!club || !p.contract) return reasons;
  const role = p.contract.role;
  const time = playingShare(p);
  if (time && !p.youth) {
    const gap = time.share - ROLE_MINUTES[role];
    // A benched star (-20) or an unused rotation player (-18) ends below LOW; a backup does not.
    const delta = Math.round(clamp(gap * 40, -20, 5));
    if (delta !== 0) reasons.push({ key: delta < 0 ? 'tooLittle' : 'playing', delta, params: { played: time.played, of: time.of, role: `@squadRole.${role}` } });
  }
  const results = clubResults ?? recentResults(state, club.id);
  const form = results.reduce((s, r) => s + r, 0);
  if (Math.abs(form) >= 2) reasons.push({ key: form > 0 ? 'winning' : 'losing', delta: Math.round(form * 1.5) });
  const daysLeft = p.contract.endDate - state.date;
  if (daysLeft < 183 && overall(p) >= 60 && !p.youth) reasons.push({ key: 'contractEnding', delta: -4 });
  const fair = fairWage(overall(p), club.reputation);
  // 0.65, not higher: new games scale some squads' wages to about 0.7 of fair to fit revenue.
  if (p.contract.wage < fair * 0.65) reasons.push({ key: 'underpaid', delta: -5 });
  else if (p.contract.wage > fair * 1.25) reasons.push({ key: 'wellPaid', delta: 2 });
  if (p.condition.form >= 7.2) reasons.push({ key: 'inForm', delta: 2 });
  if (p.promise) reasons.push({ key: 'promise', delta: 3, params: { due: p.promise.due } });
  for (const n of p.moodNotes ?? []) if (n.until >= state.date) reasons.push({ key: n.key, delta: n.delta });
  return reasons;
}

export const targetMorale = (reasons: readonly MoraleReason[]): number => clamp(BASE + reasons.reduce((s, r) => s + r.delta, 0), 5, 95);

const isUserPlayer = (state: GameState, p: Player) => p.contract?.clubId === state.manager.clubId && state.manager.clubId !== undefined;

/** After each user match: remember the minutes of every senior player, used or not. */
export function recordMinutes(state: GameState, clubId: Id, minutes: Readonly<Record<Id, number>>): void {
  if (clubId !== state.manager.clubId) return;
  const club = state.clubs[clubId];
  if (!club) return;
  for (const id of club.squadIds) {
    const p = state.players[id];
    if (!p) continue;
    // Injured or banned matches do not count against the club.
    const away = (p.condition.injury && p.condition.injury.returnDate > state.date) || p.condition.suspendedMatches > 0;
    if (away && minutes[id] === undefined) continue;
    const r = (p.recentMinutes ??= []);
    r.push(Math.round(minutes[id] ?? 0));
    if (r.length > WINDOW) r.splice(0, r.length - WINDOW);
  }
}

function note(p: Player, key: string, delta: number, until: number): void {
  p.moodNotes = [...(p.moodNotes ?? []).filter((n) => n.key !== key), { key, delta, until }];
}

/**
 * Monday for the user's squad: morale moves a quarter of the way to its target, old notes go,
 * promises fall due, and long unhappiness may become a transfer request.
 */
export function weeklyMorale(state: GameState): void {
  const club = state.manager.clubId ? state.clubs[state.manager.clubId] : undefined;
  if (!club) return;
  const mode = state.settings.transferRequests ?? 'realistic';
  const results = recentResults(state, club.id); // every player here is in this club
  for (const id of club.squadIds) {
    const p = state.players[id];
    if (!p?.contract) continue;
    if (p.moodNotes) p.moodNotes = p.moodNotes.filter((n) => n.until >= state.date);
    if (p.promise && p.promise.due <= state.date) settlePromise(state, p);
    const c = p.condition;
    c.morale = Math.round(clamp(c.morale + (targetMorale(moraleReasons(state, p, results)) - c.morale) * 0.25, 0, 100) * 10) / 10;
    if (c.morale < LOW) p.lowMoraleSince ??= state.date;
    else if (c.morale >= LOW + 10) delete p.lowMoraleSince;
    if (p.transferRequest !== undefined && c.morale >= 50) liftRequest(state, p);
    const since = p.lowMoraleSince;
    if (p.transferRequest === undefined && since !== undefined && state.date - since >= REQUEST_DAYS[mode]) askToLeave(state, p);
  }
}

function settlePromise(state: GameState, p: Player): void {
  const promise = p.promise!;
  delete p.promise;
  const time = playingShare(p);
  const kept = (time?.share ?? 0) >= promise.expected * 0.9;
  if (kept) note(p, 'promiseKept', 4, state.date + 60);
  else note(p, 'promiseBroken', -10, state.date + 120);
  pushInbox(state, 'player', kept ? 'promiseKept' : 'promiseBroken', { player: playerName(state, p.id) }, [{ kind: 'player', id: p.id }]);
}

function askToLeave(state: GameState, p: Player): void {
  p.transferRequest = state.date;
  const worst = moraleReasons(state, p).sort((a, b) => a.delta - b.delta)[0];
  state.transfers.listed ??= {};
  state.transfers.listed[p.id] ??= p.value;
  pushInbox(state, 'player', 'transferRequest', {
    player: playerName(state, p.id), reason: `@morale.reason.${worst?.key ?? 'general'}`,
  }, [{ kind: 'player', id: p.id }]);
}

function liftRequest(state: GameState, p: Player): void {
  delete p.transferRequest;
  if (state.transfers.listed) delete state.transfers.listed[p.id];
  pushInbox(state, 'player', 'requestWithdrawn', { player: playerName(state, p.id) }, [{ kind: 'player', id: p.id }]);
}

/**
 * A talk with a player. Praise lifts an in-form player (empty praise irritates), criticism
 * stings unless deserved, a promise of minutes holds for 60 days, the future talk settles a
 * request when the reasons have gone. Returns an error key, or undefined.
 */
export function talk(state: GameState, p: Player, topic: PlayerTalkTopic): string | undefined {
  if (!isUserPlayer(state, p)) return 'notYourPlayer';
  if (p.lastTalk !== undefined && state.date - p.lastTalk < TALK_COOLDOWN) return 'talkTooSoon';
  const form = p.condition.form || 6.5;
  const until = state.date + 21;
  let now = 0;
  switch (topic) {
    case 'praise':
      now = form >= 7 ? 5 : -2;
      note(p, 'praised', now, until);
      break;
    case 'criticise':
      // Deserved criticism from a demanding pro is taken well; otherwise it hurts.
      now = form < 6.4 && p.personality.professionalism >= 12 ? 2 : -4;
      note(p, 'criticised', now, until);
      break;
    case 'promisePlayingTime': {
      if (p.promise) return 'promiseOpen';
      const role = p.contract!.role;
      p.promise = { kind: 'playingTime', made: state.date, due: state.date + PROMISE_DAYS, expected: ROLE_MINUTES[role] };
      now = 3;
      break;
    }
    case 'discussContract':
      // His view is in the reasons; the talk itself calms him a little.
      now = 2;
      note(p, 'heardOut', now, until);
      break;
    case 'discussFuture':
      if (p.transferRequest !== undefined && targetMorale(moraleReasons(state, p)) >= 45) liftRequest(state, p);
      else { now = 1; note(p, 'heardOut', now, until); }
      break;
  }
  p.lastTalk = state.date;
  p.condition.morale = Math.round(clamp(p.condition.morale + now * 0.5, 0, 100) * 10) / 10;
  return undefined;
}

/**
 * The board: what kind of club it is, what it wants this season, how much it trusts the manager
 * and why, and when it gives up on him. Also job offers to the user (GDD "Finances and board").
 */

import { ageOn, toYMD } from '../core/calendar';
import type { BoardObjective, Club, Fixture, GameState, Id, TableRow } from '../core/types';
import { expectedRevenue, wageBill } from './finance';
import { pushInbox } from './inbox';
import { computeTable, positionOf } from './table';

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export type ClubIdentity = 'selling' | 'academy' | 'ambitious' | 'stable' | 'fallenGiant';
export type BoardReason = 'league' | 'cup' | 'finance' | 'youth' | 'wages' | 'trophies' | 'objectives';

/** Below this the board warns; still below SACK_LEVEL a while after the warning, it sacks. */
export const WARN_LEVEL = 20;
export const SACK_LEVEL = 15;
export const DAYS_AFTER_WARNING = 45;
/** U21 players with at least this many league appearances count for a youth objective. */
export const YOUTH_APPS = 10;

const PATIENCE = { patient: 0.65, normal: 1, strict: 1.4 } as const;
const patienceOf = (state: GameState) => PATIENCE[state.settings.boardPatience ?? 'normal'];

const userClub = (state: GameState): Club | undefined => (state.manager.clubId ? state.clubs[state.manager.clubId] : undefined);

/** Reputation rank in its league, 1 = biggest name. */
function rankInLeague(state: GameState, club: Club): { rank: number; size: number; mean: number } {
  const ids = state.competitions[club.leagueId]?.clubIds ?? [club.id];
  const reps = ids.map((id) => state.clubs[id]?.reputation ?? 0);
  return {
    rank: reps.filter((r) => r > club.reputation).length + 1,
    size: ids.length,
    mean: reps.reduce((s, r) => s + r, 0) / Math.max(1, reps.length),
  };
}

/** Read from the club itself, so it needs no stored field and changes as the club changes. */
export function identityOf(state: GameState, club: Club): ClubIdentity {
  const { rank, size, mean } = rankInLeague(state, club);
  const tier = state.competitions[club.leagueId]?.tier ?? 1;
  if (tier > 1 && club.reputation >= mean + 12) return 'fallenGiant';
  if (club.aiProfile.transferStyle === 'winNow' && rank <= Math.ceil(size / 2)) return 'ambitious';
  if (club.aiProfile.transferStyle === 'youth' || club.facilities.youth >= 16) return 'academy';
  if (rank > size / 2 && club.finances.balance < expectedRevenue(state, club).total * 0.5) return 'selling';
  return 'stable';
}

/** U21 players of the club with YOUTH_APPS league appearances this season. */
export function youthPlayed(state: GameState, club: Club): number {
  return Object.values(state.players).filter((p) => p.contract?.clubId === club.id
    && ageOn(p.birthDate, state.date) < 21
    && (p.seasonStats[club.leagueId]?.apps ?? 0) >= YOUTH_APPS).length;
}

function cupOf(state: GameState, clubId: Id) {
  return Object.values(state.competitions).find((c) => c.type === 'cup' && c.clubIds.includes(clubId));
}

/**
 * League target from the club's standing, a cup round for clubs in a cup, and what the club's
 * identity cares about: youth minutes, money, or a higher finish. Weights sum to 1.
 */
export function setObjectives(state: GameState): void {
  const club = userClub(state);
  const league = club && state.competitions[club.leagueId];
  if (!club || !league) { state.manager.objectives = []; return; }
  const identity = identityOf(state, club);
  const { rank } = rankInLeague(state, club);
  const tighter = identity === 'ambitious' || identity === 'fallenGiant' ? 1 : 0;
  const n = clamp(rank + 2 - tighter * 2, 1, league.clubIds.length - 3);
  const list: Omit<BoardObjective, 'weight'>[] = [];
  const weights: number[] = [];
  const add = (o: Omit<BoardObjective, 'weight'>, w: number) => { list.push(o); weights.push(w); };
  add({ id: 'b_league', kind: 'leaguePosition', target: n, status: 'pending', text: { key: 'objective.leaguePosition', params: { n } } }, 0.6);
  const cup = cupOf(state, club.id);
  if (cup?.rules.kind === 'cup') {
    const rounds = cup.rules.roundKeys.length;
    const cupRank = cup.clubIds.filter((id) => (state.clubs[id]?.reputation ?? 0) > club.reputation).length + 1;
    const target = clamp(rounds - 1 - Math.ceil(Math.log2(cupRank + 1)), 0, rounds - 1);
    add({ id: 'b_cup', kind: 'cupRound', target, status: 'pending', text: { key: 'objective.cupRound', params: { round: `@${cup.rules.roundKeys[target] ?? 'cup.final'}` } } }, 0.15);
  }
  if (identity === 'academy' || identity === 'selling') {
    const target = identity === 'academy' ? 3 : 2;
    add({ id: 'b_youth', kind: 'youth', target, status: 'pending', text: { key: 'objective.youth', params: { n: target, apps: YOUTH_APPS } } }, identity === 'academy' ? 0.3 : 0.15);
  }
  if (identity !== 'ambitious') {
    // Do not lose more than a tenth of a season's revenue.
    const target = Math.round(club.finances.balance - expectedRevenue(state, club).total * 0.1);
    add({ id: 'b_finance', kind: 'finance', target, status: 'pending', text: { key: 'objective.finance', params: { amount: target } } }, identity === 'selling' || identity === 'fallenGiant' ? 0.25 : 0.15);
  }
  const sum = weights.reduce((s, w) => s + w, 0);
  state.manager.objectives = list.map((o, i) => ({ ...o, weight: Math.round(((weights[i] ?? 0) / sum) * 100) / 100 }));
  state.manager.boardReasons = {};
}

function bump(state: GameState, reason: BoardReason, delta: number): void {
  if (delta === 0) return;
  const m = state.manager;
  const d = delta < 0 ? delta * patienceOf(state) : delta;
  m.boardConfidence = Math.round(clamp(m.boardConfidence + d, 0, 100) * 10) / 10;
  m.boardReasons ??= {};
  m.boardReasons[reason] = Math.round(((m.boardReasons[reason] ?? 0) + d) * 10) / 10;
}

/** Is the objective met with the table and the books as they stand? */
export function objectiveMet(state: GameState, o: BoardObjective, table: TableRow[], cupRound: number): boolean {
  const club = userClub(state);
  if (!club) return false;
  switch (o.kind) {
    case 'leaguePosition': return positionOf(table, club.id) <= o.target;
    case 'cupRound': return cupRound >= o.target;
    case 'youth': return youthPlayed(state, club) >= o.target;
    case 'finance': return club.finances.balance >= o.target;
    case 'style': return true;
  }
}

/**
 * First of each month in the season: league standing against the target, wages against the
 * budget and money against the finance target move the confidence a little, with the reason
 * kept. Then the warning and, later, the sack.
 */
export function monthlyBoard(state: GameState): void {
  const club = userClub(state);
  const { day, month } = toYMD(state.date);
  if (!club || day !== 1 || month < 9 && month > 5) return;
  const league = state.competitions[club.leagueId];
  const target = state.manager.objectives.find((o) => o.kind === 'leaguePosition')?.target;
  if (league?.rules.kind === 'league' && target !== undefined) {
    const fixtures = league.fixtureIds.map((id) => state.fixtures[id]).filter((f): f is Fixture => f !== undefined);
    const table = computeTable(league.clubIds, fixtures, league.rules);
    const played = table.find((r) => r.clubId === club.id)?.played ?? 0;
    if (played >= 4) bump(state, 'league', clamp((target - positionOf(table, club.id)) * 0.5, -4, 2.5));
  }
  const bill = wageBill(state, club).players;
  if (bill > club.finances.wageBudget * 1.05) bump(state, 'wages', -2);
  const money = state.manager.objectives.find((o) => o.kind === 'finance');
  if (money && club.finances.balance < money.target) bump(state, 'finance', -1.5);
  checkJob(state);
}

/** Season review: each objective met or failed, by its weight, plus trophies. */
export function seasonReview(state: GameState, table: TableRow[], cupRound: number, trophies: number): number {
  const m = state.manager;
  let met = 0;
  for (const o of m.objectives) {
    const ok = objectiveMet(state, o, table, cupRound);
    o.status = ok ? 'met' : 'failed';
    if (ok) met += 1;
    const reason: BoardReason = o.kind === 'leaguePosition' ? 'league' : o.kind === 'cupRound' ? 'cup' : o.kind === 'youth' ? 'youth' : 'finance';
    bump(state, reason, (ok ? 14 : -18) * o.weight);
  }
  const club = userClub(state);
  if (club) {
    const position = positionOf(table, club.id);
    const target = m.objectives.find((o) => o.kind === 'leaguePosition')?.target ?? position;
    bump(state, 'league', clamp(target - position, -8, 8) * 0.8);
  }
  bump(state, 'trophies', trophies * 8);
  m.boardConfidence = Math.round(m.boardConfidence);
  return met;
}

/** Warning first; the sack only after the warning, when confidence stays low. */
export function checkJob(state: GameState): void {
  const m = state.manager;
  const club = userClub(state);
  if (!club) return;
  if (m.boardConfidence >= WARN_LEVEL) { delete m.warnedOn; return; }
  if (m.warnedOn === undefined) {
    m.warnedOn = state.date;
    pushInbox(state, 'board', 'boardWarning', { confidence: Math.round(m.boardConfidence) }, [{ kind: 'club', id: club.id }]);
    return;
  }
  if (m.boardConfidence < SACK_LEVEL && state.date - m.warnedOn >= DAYS_AFTER_WARNING) sack(state, club);
}

/** The board's patience ran out at the season review. */
export function sackNow(state: GameState): void {
  const club = userClub(state);
  if (club) sack(state, club);
}

function sack(state: GameState, club: Club): void {
  const m = state.manager;
  pushInbox(state, 'board', 'sacked', { club: club.name }, [{ kind: 'club', id: club.id }]);
  m.reputation = Math.max(1, Math.round(m.reputation * 0.9));
  delete m.clubId;
  delete m.warnedOn;
  delete m.lineup;
  m.objectives = [];
  m.boardReasons = {};
  makeJobOffers(state, 3);
}

/**
 * Clubs that would hire the user: a reputation the manager's name can reach, best first, not
 * his current or last club; the smallest clubs when none is that small.
 */
export function makeJobOffers(state: GameState, count: number): void {
  const m = state.manager;
  const last = m.history.at(-1)?.clubId;
  const reach = m.reputation + 8;
  const open = Object.values(state.clubs).filter((c) => c.id !== m.clubId && c.id !== last && state.competitions[c.leagueId]);
  const within = open.filter((c) => c.reputation <= reach).sort((a, b) => b.reputation - a.reputation || a.id.localeCompare(b.id));
  // Nobody that small? The smallest clubs still call.
  const smallest = open.filter((c) => c.reputation > reach).sort((a, b) => a.reputation - b.reputation || a.id.localeCompare(b.id));
  const candidates = [...within, ...smallest];
  const until = state.date + 30;
  m.jobOffers = candidates.slice(0, count).map((c) => ({ clubId: c.id, until }));
  for (const o of m.jobOffers) {
    const c = state.clubs[o.clubId];
    if (!c) continue;
    const id = pushInbox(state, 'board', 'jobOffer', { club: c.name }, [{ kind: 'club', id: c.id }]);
    // Without a club, Continue stops here: the offers are what there is to do.
    const item = state.inbox.find((x) => x.id === id);
    if (item && !m.clubId) item.requiresAction = true;
  }
}

/** End of season: a manager who outgrew his club hears from a bigger one. */
export function summerJobOffer(state: GameState): void {
  const m = state.manager;
  const club = userClub(state);
  if (!club || m.reputation < club.reputation + 10) return;
  const bigger = Object.values(state.clubs)
    .filter((c) => c.reputation > club.reputation && c.reputation <= m.reputation + 5 && state.competitions[c.leagueId])
    .sort((a, b) => b.reputation - a.reputation || a.id.localeCompare(b.id))[0];
  if (!bigger) return;
  m.jobOffers = [{ clubId: bigger.id, until: state.date + 30 }];
  pushInbox(state, 'board', 'jobOffer', { club: bigger.name }, [{ kind: 'club', id: bigger.id }]);
}

/** Drop offers past their date; a manager without a club soon hears from other clubs. */
export function expireJobOffers(state: GameState): void {
  const m = state.manager;
  if (m.jobOffers?.length) m.jobOffers = m.jobOffers.filter((o) => o.until >= state.date);
  if (!m.clubId && !m.jobOffers?.length) makeJobOffers(state, 3);
}

/** Take a job on offer. Returns an error key, or undefined. */
export function takeJob(state: GameState, clubId: Id): string | undefined {
  const m = state.manager;
  if (!m.jobOffers?.some((o) => o.clubId === clubId && o.until >= state.date)) return 'noJobOffer';
  if (!state.clubs[clubId]) return 'noClub';
  m.clubId = clubId;
  m.jobOffers = [];
  for (const x of state.inbox) if (x.title.key === 'inbox.jobOffer.title') x.read = true;
  m.boardConfidence = 55;
  delete m.warnedOn;
  delete m.lineup;
  setObjectives(state);
  return undefined;
}

/** Walk away: no club, a small dent to the name, offers from clubs that want him. */
export function resign(state: GameState): string | undefined {
  const club = userClub(state);
  if (!club) return 'noClub';
  state.manager.reputation = Math.max(1, Math.round(state.manager.reputation * 0.95));
  pushInbox(state, 'board', 'resigned', { club: club.name }, [{ kind: 'club', id: club.id }]);
  state.manager.history.push({ seasonId: state.seasonId, clubId: club.id, competitionId: club.leagueId, trophies: [] });
  delete state.manager.clubId;
  delete state.manager.lineup;
  delete state.manager.warnedOn;
  state.manager.objectives = [];
  makeJobOffers(state, 3);
  return undefined;
}

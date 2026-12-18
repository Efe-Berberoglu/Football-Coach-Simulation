/** The day loop. A day is: user match (stop) -> other matches -> cup draws -> night -> next morning. */

import type { AdvanceResult, StopKind } from '../core/api';
import { toYMD, weekday } from '../core/calendar';
import { Rng } from '../core/rng';
import type { Fixture, GameState, Id, MatchReport, Player } from '../core/types';
import { quickSim } from '../engine/quick';
import { overall } from '../engine/ratings';
import { developMonth } from './development';
import { playerName, pushInbox } from './inbox';
import { matchContext, matchRng, recordReport } from './match';
import { rollSeason } from './rollover';
import { drawNextCupRound } from './season';
import { aiSummerMarket, completeSquads } from './squads';
import { expireJobOffers, monthlyBoard } from './board';
import { fixturesOn } from './fixtureIndex';
import { monthlyMoney, weeklyMoney } from './finance';
import { weeklyMorale } from './morale';
import { previewIntakes, runIntakes } from './youth';
import { aiBidsForUser, deadlineDigest, expireOffers, payInstallments, scoutReports } from './transfers';
import { marketValue } from './valuation';

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Runs a system on its own stream and stores the master stream back in the save. */
function withRng<T>(state: GameState, label: string, run: (rng: Rng) => T): T {
  const master = new Rng(state.rngState);
  const stream = master.fork(label);
  state.rngState = master.state;
  return run(stream);
}

const involves = (f: Fixture, clubId: Id | undefined) => clubId !== undefined && (f.homeId === clubId || f.awayId === clubId);

function openFixtures(state: GameState): Fixture[] {
  return fixturesOn(state, state.date).filter((f) => !f.result);
}

/** The user's unplayed match today, if any. */
export function userFixtureToday(state: GameState): Fixture | undefined {
  return openFixtures(state).find((f) => involves(f, state.manager.clubId));
}

/** Plays today's remaining matches and draws cup rounds that became possible. */
function finishMatchday(state: GameState, played: Id[]): void {
  const fixtures = openFixtures(state);
  if (fixtures.length === 0) return;
  withRng(state, 'results', (rng) => {
    // Line-ups first, so no match sees another's effects from the same day.
    const reports = fixtures.map((f) => quickSim.simulate(matchContext(state, f.id), matchRng(state, f.id)));
    fixtures.forEach((f, i) => {
      const report = reports[i];
      if (report) recordReport(state, f, report, rng);
      played.push(f.id);
    });
  });
  drawCups(state);
}

function drawCups(state: GameState): void {
  for (const comp of Object.values(state.competitions)) {
    if (comp.rules.kind !== 'cup') continue;
    const before = comp.fixtureIds.length;
    if (!withRng(state, `draw:${comp.id}`, (rng) => drawNextCupRound(state, comp, rng))) continue;
    const own = comp.fixtureIds.slice(before).map((id) => state.fixtures[id]).find((f) => f && involves(f, state.manager.clubId));
    if (!own) continue;
    const opponent = state.clubs[own.homeId === state.manager.clubId ? own.awayId : own.homeId];
    pushInbox(
      state, 'match', 'cupDraw',
      { opponent: opponent?.name ?? '?', round: `@${comp.rules.roundKeys[own.round] ?? 'cup.final'}`, cup: comp.name },
      [{ kind: 'fixture', id: own.id }],
    );
  }
}

function minutesShare(p: Player, monthsPlayed: number): number {
  if (p.youth) return 0.6; // academy matches are not simulated
  if (monthsPlayed < 1) return 0.5;
  let minutes = 0;
  for (const line of Object.values(p.seasonStats)) minutes += line.minutes;
  return Math.min(1, minutes / (monthsPlayed * 4 * 90));
}

/**
 * Every player as an array, in Object.values() order. Object.values() on 10,000+ players costs
 * about 2 ms, which the morning paid every day. Players only leave the save (and are re-created)
 * at the rollover, so the list is rebuilt when the season changes. Within a season a new player
 * always takes the next id (nextId, `p_<n>`) and is stored at once, so ids issued since the last
 * look are checked and appended in order.
 */
const playerLists = new WeakMap<GameState['players'], { seasonId: number; idCounter: number; list: Player[] }>();

function allPlayers(state: GameState): readonly Player[] {
  const cached = playerLists.get(state.players);
  if (!cached || cached.seasonId !== state.seasonId || cached.idCounter > state.idCounter) {
    const list = Object.values(state.players);
    playerLists.set(state.players, { seasonId: state.seasonId, idCounter: state.idCounter, list });
    return list;
  }
  for (let n = cached.idCounter + 1; n <= state.idCounter; n++) {
    const p = state.players[`p_${n}`];
    if (p) cached.list.push(p);
  }
  cached.idCounter = state.idCounter;
  return cached.list;
}

/** Everything that happens overnight, once per calendar day. */
const RECOVERY = { slow: 0.7, normal: 1, fast: 1.35 } as const;

function morning(state: GameState): void {
  const { date } = state;
  const { day, month } = toYMD(date);
  const isMonday = weekday(date) === 0;
  const monthsPlayed = month >= 8 ? month - 8 : month + 4; // 1 September = 1, 1 June = 10
  const userSquad = new Set(state.manager.clubId ? state.clubs[state.manager.clubId]?.squadIds : []);
  const recovery = RECOVERY[state.settings.recovery ?? 'normal'];
  withRng(state, 'daily', (rng) => {
    for (const p of allPlayers(state)) {
      if (p.retired) continue;
      const c = p.condition;
      if (c.fitness < 100) c.fitness = Math.min(100, c.fitness + (3 + p.attributes.stamina / 22) * recovery);
      if (c.sharpness > 40) c.sharpness = Math.max(40, c.sharpness - 0.8);
      if (c.injury && c.injury.returnDate <= date) {
        delete c.injury;
        c.sharpness = Math.min(c.sharpness, 45);
        if (p.contract && p.contract.clubId === state.manager.clubId) {
          pushInbox(state, 'injury', 'recovered', { player: playerName(state, p.id) }, [{ kind: 'player', id: p.id }]);
        }
      }
      if (isMonday && !userSquad.has(p.id)) c.morale = clamp(c.morale + (56 - c.morale) * 0.06, 0, 100);
      if (day === 1 && month !== 7) {
        developMonth(p, date, minutesShare(p, monthsPlayed), rng);
        p.value = marketValue(p, date);
        p.reputation = Math.round(clamp(p.reputation + ((overall(p) - 45) * 2 - p.reputation) * 0.08, 1, 100));
      }
    }
  });
  if (isMonday) weeklyMorale(state);
  weeklyMoney(state);
  monthlyMoney(state);
  monthlyBoard(state);
  expireJobOffers(state);
  payInstallments(state);
  scoutReports(state);
  for (const e of state.calendar) {
    if (e.date !== date || (e.kind !== 'windowOpen' && e.kind !== 'windowClose')) continue;
    if (e.kind === 'windowClose') deadlineDigest(state, date - (month === 1 ? 31 : 62));
    state.transfers.window = e.kind === 'windowClose' ? null : month === 1 ? 'winter' : 'summer';
    pushInbox(state, 'transfer', e.kind);
  }
  expireOffers(state);
  if (state.transfers.window === 'winter' && day === 15) {
    withRng(state, 'winterMarket', (rng) => {
      aiSummerMarket(state, rng.fork('market'), true);
      completeSquads(state, rng.fork('squads'));
    });
  }
  withRng(state, 'bids', (rng) => aiBidsForUser(state, rng));
  withRng(state, 'youth', (rng) => {
    previewIntakes(state, rng.fork('preview'));
    runIntakes(state, rng.fork('intake'));
  });
}

const needsDecision = (state: GameState) => state.inbox.find((m) => m.requiresAction && !m.read);

/** News worth stopping Continue for under the 'important' setting. */
export const IMPORTANT_NEWS: ReadonlySet<string> = new Set([
  'bidReceived', 'transferRequest', 'boardWarning', 'sacked', 'jobOffer', 'saleCollapsed', 'playerSold',
  'preContractJoined', 'promiseBroken', 'youthIntake', 'windowOpen', 'windowClose', 'scoutReport', 'injury',
]);

/** The first new message of the morning that the user wants Continue to stop for. */
export function smartStop(state: GameState, before: number): { kind: StopKind; refId: Id } | undefined {
  const mode = state.settings.smartStops ?? 'important';
  if (mode === 'off') return undefined;
  for (let i = before; i < state.inbox.length; i++) {
    const m = state.inbox[i]!;
    const key = m.title.key.replace(/^inbox\./, '').replace(/\.title$/, '');
    if (mode === 'all' || IMPORTANT_NEWS.has(key)) {
      return { kind: key === 'bidReceived' || key === 'transferRequest' ? 'transferEvent' : key === 'sacked' ? 'sacked' : key === 'jobOffer' ? 'jobOffer' : 'news', refId: m.id };
    }
  }
  return undefined;
}

export function advance(state: GameState, until: 'nextStop' | 'nextDay' | 'nextMatch'): AdvanceResult {
  const from = state.date;
  const firstNewId = state.idCounter;
  const playedFixtureIds: Id[] = [];
  const finish = (stop: AdvanceResult['stop']): AdvanceResult => ({
    from, to: state.date, stop, playedFixtureIds,
    newInboxIds: state.inbox.filter((m) => Number(m.id.slice(2)) > firstNewId).map((m) => m.id),
  });

  for (let guard = 0; guard < 800; guard++) {
    const decision = needsDecision(state);
    if (decision) return finish({ kind: 'decision', refId: decision.id });
    const own = userFixtureToday(state);
    if (own) return finish({ kind: 'userMatch', refId: own.id });

    finishMatchday(state, playedFixtureIds);
    if (state.calendar.some((e) => e.kind === 'seasonEnd' && e.date === state.date)) {
      withRng(state, 'rollover', (rng) => rollSeason(state, rng)); // moves the date to 1 July
      return finish({ kind: 'seasonEnd' });
    }
    state.date++;
    const inboxBefore = state.inbox.length;
    morning(state);
    if (until === 'nextDay') return finish({ kind: 'none' });
    const news = until === 'nextStop' ? smartStop(state, inboxBefore) : undefined;
    if (news) return finish(news);
  }
  throw new Error('advance() found no stop within 800 days');
}

/** Stores a match the user played or watched, then finishes that matchday. */
export function recordUserMatch(state: GameState, fixtureId: Id, report: MatchReport): void {
  const fixture = state.fixtures[fixtureId];
  if (!fixture) throw new Error(`Unknown fixture ${fixtureId}`);
  if (fixture.date !== state.date) throw new Error(`Fixture ${fixtureId} is not played today`);
  withRng(state, 'userResult', (rng) => recordReport(state, fixture, report, rng));
  finishMatchday(state, []);
  drawCups(state);
}

/** "Result only": quick-simulates the user's match and records it. */
export function playUserMatch(state: GameState, fixtureId: Id): MatchReport {
  const report = quickSim.simulate(matchContext(state, fixtureId), matchRng(state, fixtureId));
  recordUserMatch(state, fixtureId, report);
  return report;
}

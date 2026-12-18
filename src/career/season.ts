/**
 * Builds a season: league fixtures, cup rounds and the calendar. Used for the first
 * season by world generation and for every later one by the rollover.
 */

import { fromYMD, seasonEnd, seasonStart } from '../core/calendar';
import type { Rng } from '../core/rng';
import type { CalendarEvent, Competition, Fixture, GameDate, GameState, Id } from '../core/types';
import { drawRound, roundCount, roundWinners } from './cup';
import { cupDates, scheduleLeague } from './fixtures';

/** "cup.final", "cup.semi", "cup.quarter", "cup.r16", "cup.r32"... first round first. */
export function cupRoundKeys(clubCount: number): string[] {
  const rounds = roundCount(clubCount);
  return Array.from({ length: rounds }, (_, i) => {
    const clubsLeft = 2 ** (rounds - i);
    if (clubsLeft === 2) return 'cup.final';
    if (clubsLeft === 4) return 'cup.semi';
    if (clubsLeft === 8) return 'cup.quarter';
    return `cup.r${clubsLeft}`;
  });
}

function addFixtures(state: GameState, comp: Competition, fixtures: readonly Fixture[]): void {
  for (const f of fixtures) {
    state.fixtures[f.id] = f;
    comp.fixtureIds.push(f.id);
  }
}

function drawCup(state: GameState, comp: Competition, round: number, clubIds: readonly Id[], rng: Rng): void {
  const date = cupDates(comp.seasonId, roundCount(comp.clubIds.length))[round];
  if (date === undefined) throw new RangeError(`${comp.id} has no round ${round}`);
  const clubs = clubIds.map((id) => ({ id, reputation: state.clubs[id]?.reputation ?? 0 }));
  addFixtures(
    state, comp,
    drawRound({ competitionId: comp.id, seasonId: comp.seasonId, round, date, legs: 1, clubs, rng }).fixtures,
  );
}

/** Clubs still in the cup after `round`, or undefined while a tie of that round is open. */
export function cupSurvivors(state: GameState, comp: Competition, round: number): Id[] | undefined {
  let alive: Id[] = [...comp.clubIds];
  for (let r = 0; r <= round; r++) {
    const ties = comp.fixtureIds
      .map((id) => state.fixtures[id])
      .filter((f): f is Fixture => f !== undefined && f.round === r);
    if (ties.length === 0) return undefined;
    const playing = new Set(ties.flatMap((f) => [f.homeId, f.awayId]));
    const winners = roundWinners(ties, alive.filter((id) => !playing.has(id)));
    if (!winners) return undefined;
    alive = winners;
  }
  return alive;
}

/** Draws the next round once the last drawn one is complete. Returns true if it drew. */
export function drawNextCupRound(state: GameState, comp: Competition, rng: Rng): boolean {
  const last = comp.fixtureIds.reduce((m, id) => Math.max(m, state.fixtures[id]?.round ?? -1), -1);
  if (last < 0 || last + 1 >= roundCount(comp.clubIds.length)) return false;
  const alive = cupSurvivors(state, comp, last);
  if (!alive || alive.length < 2) return false;
  drawCup(state, comp, last + 1, alive, rng);
  return true;
}

/**
 * Sets up every competition for `seasonId`: clears old fixtures, schedules leagues around
 * the cup dates, draws the first cup round and rebuilds the calendar.
 * Expects each competition's clubIds to be final.
 */
export function setupSeason(state: GameState, seasonId: number, rng: Rng): void {
  state.seasonId = seasonId;
  state.fixtures = {};
  const competitions = Object.values(state.competitions);

  for (const comp of competitions) {
    comp.seasonId = seasonId;
    comp.fixtureIds = [];
    if (comp.rules.kind === 'cup') comp.rules.roundKeys = cupRoundKeys(comp.clubIds.length);
  }
  const blocked = new Set<GameDate>(
    competitions
      .filter((c) => c.rules.kind === 'cup')
      .flatMap((c) => cupDates(seasonId, roundCount(c.clubIds.length))),
  );
  for (const comp of competitions) {
    const stream = rng.fork(`season:${comp.id}`);
    if (comp.rules.kind === 'league') {
      addFixtures(state, comp, scheduleLeague({
        competitionId: comp.id, clubIds: comp.clubIds, meetings: comp.rules.meetings, seasonId, rng: stream, blocked,
      }));
    } else {
      drawCup(state, comp, 0, comp.clubIds, stream);
    }
  }

  const events: CalendarEvent[] = [
    { date: seasonStart(seasonId), kind: 'seasonStart' },
    { date: seasonStart(seasonId), kind: 'windowOpen' },
    { date: fromYMD(seasonId, 8, 31), kind: 'windowClose' },
    { date: fromYMD(seasonId + 1, 1, 1), kind: 'windowOpen' },
    { date: fromYMD(seasonId + 1, 1, 31), kind: 'windowClose' },
    { date: fromYMD(seasonId + 1, 6, 5), kind: 'awards' },
    { date: fromYMD(seasonId + 1, 6, 10), kind: 'boardReview' },
    { date: seasonEnd(seasonId), kind: 'seasonEnd' },
    ...Object.values(state.nations).map((n): CalendarEvent => ({
      date: seasonStart(seasonId) + n.youthIntakeDay, kind: 'youthIntake', refId: n.id,
    })),
  ];
  state.calendar = events.sort((a, b) => a.date - b.date);
}

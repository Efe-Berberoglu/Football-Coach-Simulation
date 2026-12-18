import { describe, expect, it } from 'vitest';
import { drawRound, roundCount, roundWinners, tieWinner } from '../../src/career/cup';
import { cupDates, leagueDates, roundRobin, scheduleLeague } from '../../src/career/fixtures';
import { computeTable, positionOf } from '../../src/career/table';
import { toYMD, weekday } from '../../src/core/calendar';
import { Rng } from '../../src/core/rng';
import type { Fixture, LeagueRules, MatchSummary } from '../../src/core/types';

const clubs = (n: number) => Array.from({ length: n }, (_, i) => `c_${String(i).padStart(2, '0')}`);

function result(homeGoals: number, awayGoals: number, shootout?: { home: number; away: number }): MatchSummary {
  return { homeGoals, awayGoals, ...(shootout ? { shootout } : {}), goals: [], detailed: false } as unknown as MatchSummary;
}
let n = 0;
function match(homeId: string, awayId: string, hg: number, ag: number, date = ++n): Fixture {
  return { id: `f_${date}`, competitionId: 'k', round: 0, date, homeId, awayId, result: result(hg, ag) };
}

describe('roundRobin', () => {
  for (const size of [2, 4, 5, 18, 19, 20]) {
    it(`is complete and balanced for ${size} clubs`, () => {
      const ids = clubs(size);
      const pairs = roundRobin(ids, 2, new Rng(size));
      expect(pairs).toHaveLength(size * (size - 1));
      expect(new Set(pairs.map((p) => `${p.homeId}>${p.awayId}`)).size).toBe(pairs.length);
      const rounds = (size % 2 ? size : size - 1) * 2;
      for (const id of ids) {
        const own = pairs.filter((p) => p.homeId === id || p.awayId === id).sort((a, b) => a.round - b.round);
        expect(new Set(own.map((p) => p.round)).size).toBe(own.length); // once per round
        expect(Math.max(...own.map((p) => p.round))).toBeLessThan(rounds);
        const venue = own.map((p) => (p.homeId === id ? 'H' : 'A')).join('');
        expect(venue).not.toMatch(/HHHH|AAAA/);
        const half = venue.slice(0, size - 1);
        expect(Math.abs(half.split('H').length - half.split('A').length)).toBeLessThanOrEqual(1);
      }
    });
  }
});

describe('dates', () => {
  it('keeps cup Wednesdays and league dates apart, with at least 3 days between rounds', () => {
    for (const season of [2026, 2027, 2031]) {
      const cup = cupDates(season, 6);
      for (const d of cup) expect(weekday(d)).toBe(2);
      for (const rounds of [34, 38, 46]) {
        const dates = leagueDates(season, rounds, new Set(cup));
        expect(dates).toHaveLength(rounds);
        for (let i = 1; i < dates.length; i++) expect(dates[i]! - dates[i - 1]!).toBeGreaterThanOrEqual(3);
        expect(dates.some((d) => cup.includes(d))).toBe(false);
        expect(toYMD(dates[0]!).month).toBe(8);
        expect(toYMD(dates.at(-1)!).month).toBe(5);
      }
    }
    expect(() => leagueDates(2026, 120)).toThrow(RangeError);
  });

  it('never schedules a club twice within 3 days, and is deterministic', () => {
    const make = () => scheduleLeague({ competitionId: 'k_1', clubIds: clubs(20), meetings: 2, seasonId: 2026, rng: new Rng(9) });
    const fixtures = make();
    expect(fixtures).toEqual(make());
    expect(new Set(fixtures.map((f) => f.id)).size).toBe(380);
    for (const id of clubs(20)) {
      const dates = fixtures.filter((f) => f.homeId === id || f.awayId === id).map((f) => f.date).sort((a, b) => a - b);
      for (let i = 1; i < dates.length; i++) expect(dates[i]! - dates[i - 1]!).toBeGreaterThanOrEqual(3);
    }
  });
});

describe('table', () => {
  const rules = (tiebreakers: LeagueRules['tiebreakers']) => ({ kind: 'league', pointsWin: 3, pointsDraw: 1, tiebreakers }) as unknown as LeagueRules;

  it('counts results and form, ignoring unplayed and foreign fixtures', () => {
    const open = { ...match('a', 'b', 0, 0), result: undefined } as Fixture;
    const t = computeTable(['a', 'b'], [match('a', 'b', 2, 1), match('b', 'a', 0, 0), match('a', 'x', 9, 0), open], rules(['gd']));
    expect(t[0]).toEqual({ clubId: 'a', played: 2, won: 1, drawn: 1, lost: 0, gf: 2, ga: 1, points: 4, form: ['W', 'D'] });
    expect(positionOf(t, 'b')).toBe(2);
    expect(positionOf(t, 'x')).toBe(0);
  });

  it('applies goal difference or head-to-head first, as configured', () => {
    // a and b both end on 6 points; a beat b, b has the better goal difference.
    const games = [match('a', 'b', 1, 0), match('a', 'c', 1, 0), match('c', 'a', 3, 0), match('b', 'c', 5, 0), match('c', 'b', 0, 4)];
    expect(computeTable(['a', 'b', 'c'], games, rules(['gd'])).map((r) => r.clubId)).toEqual(['b', 'a', 'c']);
    expect(computeTable(['a', 'b', 'c'], games, rules(['h2h', 'gd'])).map((r) => r.clubId)).toEqual(['a', 'b', 'c']);
  });

  it('falls back to the club id, so the order is always stable', () => {
    expect(computeTable(['c', 'a', 'b'], [], rules(['gd', 'gf', 'h2h', 'wins'])).map((r) => r.clubId)).toEqual(['a', 'b', 'c']);
  });
});

describe('cup', () => {
  const entrants = (count: number) => clubs(count).map((id, i) => ({ id, reputation: 90 - i }));
  const draw = (count: number) => drawRound({ competitionId: 'k', seasonId: 2026, round: 0, date: 100, legs: 1, clubs: entrants(count), rng: new Rng(3) });

  it('gives byes to the best clubs and reaches a power of two', () => {
    const { fixtures, byes } = draw(40);
    expect(roundCount(40)).toBe(6);
    expect(byes).toEqual(clubs(40).slice(0, 24));
    expect(fixtures).toHaveLength(8);
    expect(draw(32).byes).toEqual([]);
    const all = [...byes, ...fixtures.flatMap((f) => [f.homeId, f.awayId])];
    expect(new Set(all).size).toBe(40);
  });

  it('decides one-leg ties by goals, then the shootout', () => {
    expect(tieWinner([match('a', 'b', 1, 2)])).toBe('b');
    expect(tieWinner([match('a', 'b', 1, 1)])).toBeUndefined();
    expect(tieWinner([{ ...match('a', 'b', 1, 1), result: result(1, 1, { home: 5, away: 4 }) }])).toBe('a');
  });

  it('decides two-leg ties on aggregate', () => {
    expect(tieWinner([match('a', 'b', 2, 0), match('b', 'a', 1, 0)])).toBe('a');
    const first = match('a', 'b', 2, 0); // created first, so it has the earlier date
    const second = { ...match('b', 'a', 2, 0), result: result(2, 0, { home: 3, away: 4 }) };
    expect(tieWinner([first, second])).toBe('a');
    expect(roundWinners([match('a', 'b', 2, 0), { ...match('c', 'd', 0, 0), result: undefined } as Fixture], ['e'])).toBeUndefined();
    expect(roundWinners([match('a', 'b', 2, 0)], ['e'])).toEqual(['e', 'a']);
  });
});

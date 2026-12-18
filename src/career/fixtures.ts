/**
 * Round-robin pairing generation and season fixture date scheduling.
 * Pure, deterministic logic: no Date, no Math.random, no DOM/React.
 */

import { addDays, fromYMD, nextWeekday, weekday } from '../core/calendar';
import type { Rng } from '../core/rng';
import type { Fixture, GameDate, Id } from '../core/types';

const WEDNESDAY = 2;
const SATURDAY = 5;
const MIN_ROUND_GAP_DAYS = 3;

export interface Pairing {
  round: number;
  homeId: Id;
  awayId: Id;
}

/** Previous date on or before `date` that falls on `weekdayIndex` (0 = Monday). */
function prevWeekday(date: GameDate, weekdayIndex: number): GameDate {
  const diff = (weekday(date) - weekdayIndex + 7) % 7;
  return addDays(date, -diff);
}

/** Collects all dates matching `weekdayIndex` in `[start, end]`, skipping `blocked`. */
function collectWeekdays(
  start: GameDate,
  end: GameDate,
  weekdayIndex: number,
  blocked?: ReadonlySet<GameDate>,
): GameDate[] {
  const dates: GameDate[] = [];
  let cur = nextWeekday(start, weekdayIndex);
  while (cur <= end) {
    if (blocked === undefined || !blocked.has(cur)) {
      dates.push(cur);
    }
    cur = addDays(cur, 7);
  }
  return dates;
}

/** Picks `count` strictly increasing dates spanning `candidates` from first to last. */
function spreadEndpoints(
  candidates: readonly GameDate[],
  count: number,
  singlePick: 'first' | 'last',
): GameDate[] {
  if (count === 0) return [];
  if (count > candidates.length) {
    throw new RangeError(`Cannot fit ${count} rounds into ${candidates.length} dates`);
  }
  if (count === 1) {
    const picked = singlePick === 'first' ? candidates[0] : candidates[candidates.length - 1];
    if (picked === undefined) {
      throw new RangeError('No candidate dates available');
    }
    return [picked];
  }
  const result: GameDate[] = [];
  const lastIdx = candidates.length - 1;
  const steps = count - 1;
  for (let i = 0; i < count; i++) {
    const idx = Math.floor((2 * i * lastIdx + steps) / (2 * steps));
    const date = candidates[idx];
    if (date === undefined) {
      throw new RangeError('Date index out of bounds');
    }
    result.push(date);
  }
  return result;
}

/** Picks `count` strictly increasing dates distributed across the interior of `candidates`. */
function spreadInterior(candidates: readonly GameDate[], count: number): GameDate[] {
  if (count === 0) return [];
  if (count > candidates.length) {
    throw new RangeError(`Cannot fit ${count} midweek rounds into ${candidates.length} dates`);
  }
  const result: GameDate[] = [];
  const total = candidates.length;
  for (let i = 0; i < count; i++) {
    const idx = Math.floor(((2 * i + 1) * total) / (2 * count));
    const date = candidates[idx];
    if (date === undefined) {
      throw new RangeError('Date index out of bounds');
    }
    result.push(date);
  }
  return result;
}

/**
 * Generates round-robin pairings using the circle method over a shuffled club order.
 * Odd club counts add one bye per round. With 2 meetings, the second half mirrors the
 * first with home and away swapped. Every club has at most 3 consecutive home or away
 * matches and home/away counts per half differ by at most 1.
 */
export function roundRobin(clubIds: readonly Id[], meetings: 1 | 2, rng: Rng): Pairing[] {
  if (clubIds.length < 2) return [];

  const slots: (Id | null)[] = rng.shuffle([...clubIds]);
  if (slots.length % 2 === 1) {
    // Placing the bye in the fixed pivot keeps every real club's home/away counts equal per half.
    slots.push(null);
  }

  const n = slots.length;
  const ringSize = n - 1;
  const pivot = slots[n - 1] ?? null;
  const ring = slots.slice(0, ringSize);
  const halfPairs = n / 2;

  const firstHalf: Pairing[] = [];

  for (let round = 0; round < ringSize; round++) {
    const at = (pos: number): Id | null => ring[(pos - round + ringSize) % ringSize] ?? null;

    // Pair 0 (position 0 vs fixed pivot): alternate home/away each round.
    const pos0 = at(0);
    if (pos0 !== null && pivot !== null) {
      if (round % 2 === 0) {
        firstHalf.push({ round, homeId: pivot, awayId: pos0 });
      } else {
        firstHalf.push({ round, homeId: pos0, awayId: pivot });
      }
    }

    // Remaining pairs (k vs ringSize - k): odd positions are home, even positions are away.
    // Because ringSize is odd, k and ringSize - k always have opposite parity.
    for (let k = 1; k < halfPairs; k++) {
      const a = at(k);
      const b = at(ringSize - k);
      if (a === null || b === null) continue;
      if (k % 2 === 1) {
        firstHalf.push({ round, homeId: a, awayId: b });
      } else {
        firstHalf.push({ round, homeId: b, awayId: a });
      }
    }
  }

  if (meetings === 1) {
    return firstHalf;
  }

  const all: Pairing[] = [...firstHalf];
  for (const p of firstHalf) {
    all.push({
      round: p.round + ringSize,
      homeId: p.awayId,
      awayId: p.homeId,
    });
  }
  return all;
}

/**
 * Returns strictly increasing Wednesday dates spread evenly from late September
 * to mid May of the given season.
 */
export function cupDates(seasonId: number, rounds: number): GameDate[] {
  if (!Number.isInteger(rounds) || rounds < 0) {
    throw new RangeError(`Invalid round count: ${rounds}`);
  }
  if (rounds === 0) return [];

  const start = fromYMD(seasonId, 9, 20);
  const end = fromYMD(seasonId + 1, 5, 20);
  const wednesdays = collectWeekdays(start, end, WEDNESDAY);
  return spreadEndpoints(wednesdays, rounds, 'last');
}

/**
 * Returns strictly increasing league matchday dates from the second Saturday of August
 * to the last Saturday of May, with at least 3 days between rounds. Uses Saturdays when
 * they suffice (spread evenly if fewer rounds), and adds unblocked midweek Wednesdays
 * spread over the season when more rounds are required.
 */
export function leagueDates(
  seasonId: number,
  rounds: number,
  blocked?: ReadonlySet<GameDate>,
): GameDate[] {
  if (!Number.isInteger(rounds) || rounds < 0) {
    throw new RangeError(`Invalid round count: ${rounds}`);
  }
  if (rounds === 0) return [];

  const firstSatAug = nextWeekday(fromYMD(seasonId, 8, 1), SATURDAY);
  const startSat = addDays(firstSatAug, 7);
  const endSat = prevWeekday(fromYMD(seasonId + 1, 5, 31), SATURDAY);

  const saturdays = collectWeekdays(startSat, endSat, SATURDAY, blocked);
  if (rounds <= saturdays.length) {
    return spreadEndpoints(saturdays, rounds, 'first');
  }

  const extraNeeded = rounds - saturdays.length;
  const firstWed = addDays(startSat, 4);
  const lastWed = addDays(endSat, -3);
  const wednesdays = collectWeekdays(firstWed, lastWed, WEDNESDAY, blocked);

  if (extraNeeded > wednesdays.length) {
    throw new RangeError(
      `Cannot fit ${rounds} rounds into ${saturdays.length} Saturdays and ${wednesdays.length} unblocked Wednesdays`,
    );
  }

  const pickedWednesdays = spreadInterior(wednesdays, extraNeeded);
  return [...saturdays, ...pickedWednesdays].sort((a, b) => a - b);
}

/**
 * Schedules a full league season: generates round-robin pairings, assigns matchday dates,
 * and shifts roughly one third of matches in eligible Saturday rounds to the following Sunday
 * (only when the next round remains at least 3 days later and the Sunday is not blocked).
 */
export function scheduleLeague(input: {
  competitionId: Id;
  clubIds: readonly Id[];
  meetings: 1 | 2;
  seasonId: number;
  rng: Rng;
  blocked?: ReadonlySet<GameDate>;
}): Fixture[] {
  const { competitionId, clubIds, meetings, seasonId, rng, blocked } = input;
  if (clubIds.length < 2) return [];

  const pairings = roundRobin(clubIds, meetings, rng);
  const roundsPerHalf = clubIds.length % 2 === 0 ? clubIds.length - 1 : clubIds.length;
  const totalRounds = roundsPerHalf * meetings;
  const dates = leagueDates(seasonId, totalRounds, blocked);

  const byRound: Pairing[][] = Array.from({ length: totalRounds }, () => []);
  for (const pairing of pairings) {
    byRound[pairing.round]?.push(pairing);
  }

  const sundayRng = rng.fork('sunday');
  const fixtures: Fixture[] = [];

  for (let round = 0; round < totalRounds; round++) {
    const roundDate = dates[round];
    const roundPairings = byRound[round];
    if (roundDate === undefined || roundPairings === undefined) continue;

    const sundayDate = addDays(roundDate, 1);
    const nextDate = dates[round + 1];
    const canMoveToSunday =
      weekday(roundDate) === SATURDAY &&
      (nextDate === undefined || nextDate - sundayDate >= MIN_ROUND_GAP_DAYS) &&
      (blocked === undefined || !blocked.has(sundayDate));

    const sundaySet = new Set<number>();
    if (canMoveToSunday && roundPairings.length >= 2) {
      const sundayCount = Math.round(roundPairings.length / 3);
      if (sundayCount > 0) {
        const indices = Array.from({ length: roundPairings.length }, (_, i) => i);
        sundayRng.shuffle(indices);
        for (let i = 0; i < sundayCount; i++) {
          const picked = indices[i];
          if (picked !== undefined) {
            sundaySet.add(picked);
          }
        }
      }
    }

    const ordered: { pairing: Pairing; date: GameDate }[] = [];
    for (let i = 0; i < roundPairings.length; i++) {
      const pairing = roundPairings[i];
      if (pairing !== undefined && !sundaySet.has(i)) {
        ordered.push({ pairing, date: roundDate });
      }
    }
    for (let i = 0; i < roundPairings.length; i++) {
      const pairing = roundPairings[i];
      if (pairing !== undefined && sundaySet.has(i)) {
        ordered.push({ pairing, date: sundayDate });
      }
    }

    for (let index = 0; index < ordered.length; index++) {
      const item = ordered[index];
      if (item === undefined) continue;
      fixtures.push({
        id: `f_${competitionId}_${seasonId}_${round}_${index}`,
        competitionId,
        round,
        date: item.date,
        homeId: item.pairing.homeId,
        awayId: item.pairing.awayId,
      });
    }
  }

  return fixtures;
}

/**
 * Knockout cup scheduling and tie resolution helpers.
 */

import type { Rng } from '../core/rng';
import type { Fixture, GameDate, Id } from '../core/types';

export interface CupClub {
  id: Id;
  reputation: number;
}

export interface DrawRoundInput {
  competitionId: Id;
  seasonId: number;
  round: number;
  date: GameDate;
  legs: 1 | 2;
  secondLegDate?: GameDate;
  clubs: readonly CupClub[];
  rng: Rng;
}

export interface DrawRoundResult {
  fixtures: Fixture[];
  byes: Id[];
}

/** Returns the number of knockout rounds needed to produce a single winner. */
export function roundCount(clubCount: number): number {
  if (!Number.isFinite(clubCount) || clubCount <= 1) {
    return 0;
  }
  let rounds = 0;
  let slots = 1;
  while (slots < clubCount) {
    slots *= 2;
    rounds++;
  }
  return rounds;
}

/**
 * Draws one knockout round. Highest-reputation clubs receive byes when the
 * club count is not a power of two; remaining clubs are drawn top half vs
 * bottom half with random pairings and home sides.
 */
export function drawRound(input: DrawRoundInput): DrawRoundResult {
  const { competitionId, seasonId, round, date, legs, secondLegDate, clubs, rng } = input;

  if (legs === 2 && secondLegDate === undefined) {
    throw new Error('secondLegDate is required for two-legged rounds');
  }

  const count = clubs.length;
  if (count <= 1) {
    return { fixtures: [], byes: clubs.map((club) => club.id) };
  }

  // Largest power of two <= count; if count is not a power of two, give byes
  // so that byes + winners equals that power of two.
  let lowerPow2 = 1;
  while (lowerPow2 * 2 <= count) {
    lowerPow2 *= 2;
  }
  const byeCount = lowerPow2 === count ? 0 : 2 * lowerPow2 - count;

  // Shuffle before stable-sorting by reputation so equal-reputation ties break fairly.
  const ordered = [...clubs];
  rng.shuffle(ordered);
  ordered.sort((a, b) => b.reputation - a.reputation);

  const byes = ordered.slice(0, byeCount).map((club) => club.id);
  const playing = ordered.slice(byeCount);
  const pairCount = playing.length / 2;

  const topHalf = playing.slice(0, pairCount);
  const bottomHalf = playing.slice(pairCount);
  rng.shuffle(topHalf);
  rng.shuffle(bottomHalf);

  const firstLegs: Fixture[] = [];
  const secondLegs: Fixture[] = [];

  for (let i = 0; i < pairCount; i++) {
    const top = topHalf[i];
    const bottom = bottomHalf[i];
    if (!top || !bottom) continue;

    const topIsHome = rng.chance(0.5);
    const homeId = topIsHome ? top.id : bottom.id;
    const awayId = topIsHome ? bottom.id : top.id;
    const baseId: Id = `f_${competitionId}_${seasonId}_${round}_${i}`;

    if (legs === 1) {
      firstLegs.push({
        id: baseId,
        competitionId,
        round,
        date,
        homeId,
        awayId,
      });
    } else if (secondLegDate !== undefined) {
      firstLegs.push({
        id: baseId,
        competitionId,
        round,
        date,
        homeId,
        awayId,
        leg: 1,
      });
      secondLegs.push({
        id: `${baseId}_2`,
        competitionId,
        round,
        date: secondLegDate,
        homeId: awayId,
        awayId: homeId,
        leg: 2,
      });
    }
  }

  return {
    fixtures: [...firstLegs, ...secondLegs],
    byes,
  };
}

function orderLegs(a: Fixture, b: Fixture): [Fixture, Fixture] {
  if (a.leg !== undefined && b.leg !== undefined && a.leg !== b.leg) {
    return a.leg < b.leg ? [a, b] : [b, a];
  }
  if (a.date !== b.date) {
    return a.date < b.date ? [a, b] : [b, a];
  }
  return [a, b];
}

function shootoutWinner(fixture: Fixture): Id | undefined {
  const shootout = fixture.result?.shootout;
  if (!shootout || shootout.home === shootout.away) {
    return undefined;
  }
  return shootout.home > shootout.away ? fixture.homeId : fixture.awayId;
}

/**
 * Resolves the winner of a one- or two-legged tie using aggregate goals
 * (including extra time) and then the shootout of the last leg. No away-goals rule.
 */
export function tieWinner(legs: readonly Fixture[]): Id | undefined {
  if (legs.length === 1) {
    const only = legs[0];
    if (!only?.result) {
      return undefined;
    }
    const { homeGoals, awayGoals } = only.result;
    if (homeGoals !== awayGoals) {
      return homeGoals > awayGoals ? only.homeId : only.awayId;
    }
    return shootoutWinner(only);
  }

  if (legs.length === 2) {
    const a = legs[0];
    const b = legs[1];
    if (!a || !b) {
      return undefined;
    }
    const [first, second] = orderLegs(a, b);
    if (!first.result || !second.result) {
      return undefined;
    }

    const clubA = first.homeId;
    const clubB = first.awayId;
    let goalsA = first.result.homeGoals;
    let goalsB = first.result.awayGoals;

    if (second.homeId === clubA && second.awayId === clubB) {
      goalsA += second.result.homeGoals;
      goalsB += second.result.awayGoals;
    } else if (second.homeId === clubB && second.awayId === clubA) {
      goalsB += second.result.homeGoals;
      goalsA += second.result.awayGoals;
    } else {
      return undefined;
    }

    if (goalsA !== goalsB) {
      return goalsA > goalsB ? clubA : clubB;
    }
    return shootoutWinner(second);
  }

  return undefined;
}

function tieKey(homeId: Id, awayId: Id): string {
  return homeId < awayId ? `${homeId}\0${awayId}` : `${awayId}\0${homeId}`;
}

/**
 * Returns all clubs advancing from a round (byes plus tie winners),
 * or undefined if any tie in the round is still undecided.
 */
export function roundWinners(
  fixtures: readonly Fixture[],
  byes: readonly Id[],
): Id[] | undefined {
  const ties = new Map<string, Fixture[]>();
  let hasSecondLeg = false;

  for (const fixture of fixtures) {
    if (fixture.leg === 2) {
      hasSecondLeg = true;
    }
    const key = tieKey(fixture.homeId, fixture.awayId);
    const existing = ties.get(key);
    if (existing) {
      existing.push(fixture);
    } else {
      ties.set(key, [fixture]);
    }
  }

  const winners: Id[] = [...byes];
  for (const tieLegs of ties.values()) {
    if (hasSecondLeg && tieLegs.length !== 2) {
      return undefined;
    }
    const winner = tieWinner(tieLegs);
    if (winner === undefined) {
      return undefined;
    }
    winners.push(winner);
  }

  return winners;
}

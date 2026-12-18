/** Picks a line-up for a tactic. Used by AI clubs and by the user's auto-pick. */

import type { GameDate, Lineup, LineupSlot, Player, Tactics } from '../core/types';
import { FORMATIONS } from './formations';
import { conditionMultiplier, effectiveRatingWith } from './strength';

export function isAvailable(player: Player, date: GameDate): boolean {
  const { injury, suspendedMatches } = player.condition;
  return !player.retired && suspendedMatches === 0 && (!injury || injury.returnDate <= date);
}

/** Tired players are rested sooner than their rating alone would suggest. */
function selectionScore(player: Player, position: LineupSlot['position']): number {
  return selectionScoreWith(player, position, conditionMultiplier(player));
}

function selectionScoreWith(player: Player, position: LineupSlot['position'], multiplier: number): number {
  const tired = Math.max(0, 75 - player.condition.fitness);
  return effectiveRatingWith(player, position, multiplier) - tired * 0.35;
}

/**
 * Best eleven from the given (available) players: strongest pairings first, then swaps
 * until no swap helps. Throws when fewer than 11 players are given.
 */
export function pickLineup(players: readonly Player[], tactics: Tactics, benchSize = 9): Lineup {
  if (players.length < 11) throw new RangeError(`Only ${players.length} players available`);
  const slots = FORMATIONS[tactics.formation];
  const keepers = players.filter((p) => p.primaryPosition === 'GK');
  // An outfield player only goes in goal, or a keeper outfield, when there is no other way.
  const penalty = (p: Player, isGoal: boolean) => ((p.primaryPosition === 'GK') === isGoal ? 0 : 200);
  // The same numbers as selectionScore(), worked out once per player and position (formations repeat positions).
  const multiplier = players.map(conditionMultiplier);
  const byPosition = new Map<LineupSlot['position'], number[]>();
  const score = slots.map((s) => {
    let row = byPosition.get(s.position);
    if (!row) {
      row = players.map((p, i) => selectionScoreWith(p, s.position, multiplier[i]!) - penalty(p, s.position === 'GK'));
      byPosition.set(s.position, row);
    }
    return row;
  });

  // Strongest pairing first: each round takes the best (slot, player) pair still open, ties to the
  // lower slot then the lower player. This is the same choice as sorting every pair once and
  // walking the list, without building and sorting about 275 objects per team and match.
  const chosen: number[] = Array<number>(slots.length).fill(-1);
  const used = new Set<number>();
  while (used.size < slots.length) {
    let bestS = -1, bestP = -1, bestV = -Infinity;
    for (let s = 0; s < slots.length; s++) {
      if (chosen[s] !== -1) continue;
      const row = score[s]!;
      for (let p = 0; p < players.length; p++) {
        if (used.has(p)) continue;
        if (row[p]! > bestV) { bestV = row[p]!; bestS = s; bestP = p; }
      }
    }
    if (bestS === -1) break;
    chosen[bestS] = bestP;
    used.add(bestP);
  }

  for (let improved = true, guard = 0; improved && guard < 20; guard++) {
    improved = false;
    for (let i = 0; i < slots.length; i++) {
      for (let j = i + 1; j < slots.length; j++) {
        const a = chosen[i]!, b = chosen[j]!;
        if (score[i]![b]! + score[j]![a]! > score[i]![a]! + score[j]![b]! + 1e-9) {
          chosen[i] = b;
          chosen[j] = a;
          improved = true;
        }
      }
      for (let p = 0; p < players.length; p++) {
        if (!used.has(p) && score[i]![p]! > score[i]![chosen[i]!]! + 1e-9) {
          used.delete(chosen[i]!);
          used.add(p);
          chosen[i] = p;
          improved = true;
        }
      }
    }
  }

  const rest = players
    .filter((_, i) => !used.has(i))
    .map((p) => ({ p, v: selectionScore(p, p.primaryPosition) }))
    .sort((x, y) => y.v - x.v || (x.p.id < y.p.id ? -1 : 1))
    .map((x) => x.p);
  const benchKeeper = rest.find((p) => keepers.includes(p));
  const bench = [...(benchKeeper ? [benchKeeper] : []), ...rest.filter((p) => p.primaryPosition !== 'GK')];

  return {
    formation: tactics.formation,
    slots: slots.map((s, i) => ({ slot: s.slot, position: s.position, playerId: players[chosen[i]!]!.id })),
    bench: bench.slice(0, benchSize).map((p) => p.id),
    tactics,
  };
}

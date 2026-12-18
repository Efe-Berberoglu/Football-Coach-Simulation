/**
 * Market value and wage level. One smooth formula, so values never spike day to day.
 * Used by world generation, transfers and contracts (see docs/CALIBRATION.md, economy).
 */

import { ageOn } from '../core/calendar';
import type { GameDate, Player } from '../core/types';
import { overall } from '../engine/ratings';

/** [age, factor]; linear in between. Peaks at 22-26, drops steeply after 29. */
const AGE_FACTOR: readonly (readonly [number, number])[] = [
  [15, 0.55], [18, 0.8], [22, 1], [26, 1], [29, 0.8], [31, 0.5], [33, 0.28], [35, 0.14], [38, 0.04],
];
/** [years left on the contract, factor]. */
const CONTRACT_FACTOR: readonly (readonly [number, number])[] = [[0, 0.2], [1, 0.45], [2, 0.75], [3, 1]];

function interpolate(points: readonly (readonly [number, number])[], x: number): number {
  let prev = points[0];
  if (!prev) return 1;
  if (x <= prev[0]) return prev[1];
  for (const p of points) {
    if (x <= p[0]) return prev[1] + ((p[1] - prev[1]) * (x - prev[0])) / Math.max(1e-9, p[0] - prev[0]);
    prev = p;
  }
  return prev[1];
}

/** Rounds to two significant digits (1 234 567 -> 1 200 000). */
export function roundMoney(n: number): number {
  if (n <= 0) return 0;
  const unit = 10 ** Math.max(0, Math.floor(Math.log10(n)) - 1);
  return Math.round(n / unit) * unit;
}

/** Fair fee for the player, ignoring the contract. Overall 60 = 1 M, 70 = 6 M, 80 = 35 M. */
export function baseValue(player: Player, date: GameDate): number {
  const age = ageOn(player.birthDate, date);
  const ovr = overall(player);
  const ageFactor = interpolate(AGE_FACTOR, age);
  // Buyers pay for growth only while there is time left for it.
  const growth = Math.max(0, player.potential - ovr) * Math.min(1, Math.max(0, (25 - age) / 7));
  const reputation = 0.9 + player.reputation / 500;
  return 1_000_000 * Math.exp(0.178 * (ovr + 0.35 * growth - 60)) * ageFactor * reputation;
}

/** Market value; 0 for a free agent, who costs no fee. */
export function marketValue(player: Player, date: GameDate): number {
  if (!player.contract) return 0;
  const yearsLeft = Math.max(0, (player.contract.endDate - date) / 365.25);
  return roundMoney(baseValue(player, date) * interpolate(CONTRACT_FACTOR, yearsLeft));
}

/** Weekly wage a player of this level earns at a club of this reputation (1..100). */
export function fairWage(ovr: number, clubReputation: number): number {
  return Math.max(250, roundMoney(3_000 * Math.exp(0.154 * (ovr - 60)) * (0.7 + clubReputation / 200)));
}

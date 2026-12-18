/**
 * Growth and ageing, applied in small monthly steps. The age curve in world/players.ts
 * sets the pace; minutes, professionalism and morale speed it up or slow it down.
 */

import type { Rng } from '../core/rng';
import type { AttributeKey, GameDate, Player } from '../core/types';
import { POSITION_WEIGHTS, rawOverall } from '../engine/ratings';
import { ageAbility, curveOf, growthLeft, headroom } from '../world/players';

const PHYSICAL: readonly AttributeKey[] = ['pace', 'acceleration', 'stamina', 'strength', 'agility', 'balance', 'jumping'];
const MENTAL: readonly AttributeKey[] = ['composure', 'reactions', 'interceptions', 'offTheBall', 'aggression'];
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** How fast this kind of attribute moves compared with the overall. */
function speed(key: AttributeKey, growing: boolean, age: number): number {
  if (PHYSICAL.includes(key)) {
    if (growing) return age < 22 ? 1 : 0.5;
    return key === 'pace' || key === 'acceleration' ? 2.4 : key === 'strength' ? 0.9 : 1.8;
  }
  if (MENTAL.includes(key)) return growing ? (age < 22 ? 0.9 : 1.4) : age < 32 ? -0.3 : 0.4;
  return growing ? 1.1 : 0.8;
}

/**
 * Growth multiplier: about 1 for an ordinary player with a fair share of minutes, 1.45 for an
 * ambitious professional who always plays, 0.4 for a careless one nobody picks.
 */
export function growthFactor(player: Player, minutesShare: number): number {
  return clamp(
    0.7 + 0.6 * clamp(minutesShare, 0, 1) + (player.personality.professionalism - 11) * 0.03 +
      (player.personality.ambition - 11) * 0.012 + (player.condition.morale - 55) * 0.002,
    0.4, 1.45,
  );
}

/**
 * Expected change of the overall over the next `years`. Potential is a ceiling, not a target:
 * a factor of 1 follows the normal age curve, which ends below it (see `headroom`). Only
 * players who do better than that get close to the ceiling.
 */
export function expectedChange(player: Player, date: GameDate, years: number, minutesShare: number): number {
  const age = (date - player.birthDate) / 365.25;
  const curve = curveOf(player.id);
  const pos = player.primaryPosition;
  const step = ageAbility(player.potential, age + years, pos, curve) - ageAbility(player.potential, age, pos, curve);
  if (step < -1e-9) return step * clamp(1.15 - (player.personality.professionalism - 11) * 0.02, 0.8, 1.3);
  const gap = player.potential - rawOverall(player.attributes, pos);
  if (gap <= 0) return 0;
  const factor = growthFactor(player, minutesShare);
  // More talent than usual for the age means faster progress.
  const usualGap = growthLeft(age, pos, curve) + headroom(age, pos, curve);
  const talent = usualGap > 0.5 ? clamp(0.7 + (0.3 * gap) / usualGap, 0.8, 1.2) : 1;
  const lateBloom = age < 29 ? gap * 0.1 * Math.max(0, factor - 1) * years : 0;
  return Math.min(gap, step * factor * talent + lateBloom);
}
/** Moves the attributes so the overall changes by about `delta`, with random rounding. */
export function applyOverallChange(player: Player, delta: number, age: number, rng: Rng): void {
  if (Math.abs(delta) < 1e-6) return;
  const growing = delta > 0;
  const weights = POSITION_WEIGHTS[player.primaryPosition];
  let weighted = 0;
  let total = 0;
  for (const [key, w] of Object.entries(weights) as [AttributeKey, number][]) {
    weighted += w * speed(key, growing, age);
    total += w;
  }
  const scale = (delta * total) / Math.max(0.2, weighted);
  const isKeeper = player.primaryPosition === 'GK';
  for (const key of Object.keys(player.attributes) as AttributeKey[]) {
    if (key.startsWith('gk') !== isKeeper && !PHYSICAL.includes(key) && !MENTAL.includes(key)) continue;
    const change = scale * speed(key, growing, age);
    const whole = Math.floor(change);
    const step = whole + (rng.chance(change - whole) ? 1 : 0);
    if (step !== 0) player.attributes[key] = clamp(player.attributes[key] + step, 1, 99);
  }
}

/** One month of development. `minutesShare` is the share of possible minutes played lately. */
export function developMonth(player: Player, date: GameDate, minutesShare: number, rng: Rng): void {
  const delta = expectedChange(player, date, 1 / 12, minutesShare);
  applyOverallChange(player, delta, (date - player.birthDate) / 365.25, rng);
}

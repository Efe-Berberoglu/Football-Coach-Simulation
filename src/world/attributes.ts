/** Attributes that follow from others. Used for new players and for saves from before schema 2. */

import type { Rng } from '../core/rng';
import type { AttributeKey, Attributes, Position } from '../core/types';

type DerivedKey = 'shotPower' | 'volleys' | 'penalties' | 'longPassing' | 'curve' | 'balance' | 'slidingTackle';

const DERIVED: Readonly<Record<DerivedKey, readonly (readonly [AttributeKey, number])[]>> = {
  shotPower: [['longShots', 0.5], ['strength', 0.3], ['finishing', 0.2]],
  volleys: [['finishing', 0.7], ['agility', 0.3]],
  penalties: [['finishing', 0.5], ['composure', 0.5]],
  longPassing: [['passing', 0.6], ['vision', 0.4]],
  curve: [['crossing', 0.5], ['setPieces', 0.5]],
  balance: [['agility', 0.8], ['dribbling', 0.2]],
  slidingTackle: [['tackling', 1]],
};

export const DERIVED_KEYS = Object.keys(DERIVED) as DerivedKey[];

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Fills in the derived attributes around the ones they follow, with some individual variation. */
export function addDerived(attributes: Attributes, rng: Rng): void {
  for (const [key, parts] of Object.entries(DERIVED) as [DerivedKey, (typeof DERIVED)[DerivedKey]][]) {
    const mean = parts.reduce((sum, [from, weight]) => sum + attributes[from] * weight, 0);
    attributes[key] = rng.normalInt(mean - 1, 4, 1, 99);
  }
}

/** 1..5 stars for the weaker foot and for ball skills; most players have 2 to 4. */
export function footSkills(attributes: Attributes, position: Position, foot: string, rng: Rng): { weakFoot: number; skillMoves: number } {
  const weakFoot = foot === 'B' ? rng.int(4, 5) : clamp(Math.round(rng.normal(2.9, 0.8)), 1, 5);
  if (position === 'GK') return { weakFoot, skillMoves: 1 };
  const ball = (attributes.dribbling + attributes.agility + attributes.firstTouch) / 3;
  return { weakFoot, skillMoves: clamp(Math.round(2.4 + (ball - 62) / 11 + rng.normal(0, 0.45)), 1, 5) };
}

/** Turns the attribute set of schema 1 into the current one. */
export function upgradeAttributes(old: Record<string, number>, rng: Rng): Attributes {
  const { decisions = 50, positioning = 50, workRate, leadership, gkOneOnOnes, ...kept } = old;
  const attributes = { ...kept, reactions: decisions, interceptions: positioning } as unknown as Attributes;
  addDerived(attributes, rng);
  return attributes;
}

/**
 * Special abilities: what a player is known for. They follow from his attributes, so they come and
 * go with them. Most only shift who gets the goal, the assist or the card; the team's strength
 * already contains the attributes, so the ability must not count twice.
 */

import type { Player } from '../core/types';

type Effect = 'score' | 'header' | 'create' | 'booking' | 'drain' | 'penaltySave';

interface Ability {
  readonly effect: Effect;
  readonly factor: number;
  readonly has: (p: Player) => boolean;
}

const ABILITIES = {
  coolFinisher: { effect: 'score', factor: 1.15, has: ({ attributes: a }) => a.finishing >= 80 && a.composure >= 78 },
  longRange: { effect: 'score', factor: 1.08, has: ({ attributes: a }) => a.longShots >= 82 && a.shotPower >= 80 },
  sprinter: { effect: 'score', factor: 1.08, has: ({ attributes: a }) => a.pace >= 86 && a.acceleration >= 84 },
  aerial: { effect: 'header', factor: 1.2, has: ({ attributes: a }) => a.heading >= 80 && a.jumping >= 76 },
  chanceMaker: { effect: 'create', factor: 1.15, has: ({ attributes: a }) => a.vision >= 82 && a.passing >= 80 },
  wideSupply: { effect: 'create', factor: 1.1, has: ({ attributes: a }) => a.crossing >= 82 && a.curve >= 74 },
  ballCarrier: { effect: 'create', factor: 1.1, has: (p) => p.attributes.dribbling >= 82 && p.skillMoves >= 4 },
  cleanTackler: { effect: 'booking', factor: 0.7, has: ({ attributes: a }) => a.tackling >= 82 && a.reactions >= 76 },
  tireless: { effect: 'drain', factor: 0.9, has: ({ attributes: a }) => a.stamina >= 86 },
  penaltySaver: { effect: 'penaltySave', factor: 0.92, has: ({ attributes: a }) => a.gkReflexes >= 84 && a.gkDiving >= 82 },
} as const satisfies Record<string, Ability>;

export type AbilityId = keyof typeof ABILITIES;
export const ABILITY_IDS = Object.keys(ABILITIES) as AbilityId[];

export function abilitiesOf(player: Player): AbilityId[] {
  return ABILITY_IDS.filter((id) => ABILITIES[id].has(player));
}

const BY_EFFECT = Object.fromEntries((['score', 'header', 'create', 'booking', 'drain', 'penaltySave'] as Effect[]).map(
  (effect) => [effect, Object.values(ABILITIES).filter((a) => a.effect === effect)],
)) as Record<Effect, Ability[]>;

/** Combined multiplier of the player's abilities for one thing; 1 without any. */
export function abilityFactor(player: Player, effect: Effect): number {
  let factor = 1;
  for (const a of BY_EFFECT[effect]) if (a.has(player)) factor *= a.factor;
  return factor;
}

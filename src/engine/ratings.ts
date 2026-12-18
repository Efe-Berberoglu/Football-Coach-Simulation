/**
 * Overall per position: a weighted mean of attributes, reduced when the player
 * is not familiar with the position. Condition (form, morale, fitness) is NOT
 * included here; the engines apply it on match day.
 */

import type { Ratings } from '../core/api';
import type { AttributeKey, Attributes, Player, Position } from '../core/types';

type Weights = Partial<Record<AttributeKey, number>>;

const FULL_BACK: Weights = {
  tackling: 5, marking: 4, interceptions: 4, pace: 5, acceleration: 4, stamina: 6, crossing: 4,
  passing: 3, reactions: 3, slidingTackle: 2, dribbling: 2, firstTouch: 2, strength: 2, agility: 1,
};
const WING_BACK: Weights = {
  crossing: 6, pace: 5, acceleration: 4, stamina: 7, tackling: 4, dribbling: 4, interceptions: 3,
  marking: 2, passing: 3, firstTouch: 3, offTheBall: 2, reactions: 2, slidingTackle: 1, agility: 2,
};
const WIDE_MID: Weights = {
  crossing: 5, dribbling: 5, pace: 4, acceleration: 4, stamina: 5, passing: 4, firstTouch: 4,
  offTheBall: 3, reactions: 3, vision: 3, longPassing: 2, tackling: 1, interceptions: 1, agility: 2, curve: 1,
};
const WINGER: Weights = {
  dribbling: 6, pace: 5, acceleration: 5, crossing: 4, firstTouch: 4, finishing: 4, offTheBall: 4,
  agility: 3, passing: 3, vision: 2, reactions: 2, composure: 1, longShots: 2, stamina: 1, curve: 1, balance: 1,
};

export const POSITION_WEIGHTS: Readonly<Record<Position, Weights>> = {
  GK: { gkReflexes: 7, gkPositioning: 6, gkHandling: 6, gkDiving: 6, gkKicking: 2, reactions: 3, composure: 1, agility: 1, jumping: 1 },
  CB: {
    marking: 6, tackling: 6, interceptions: 6, heading: 5, strength: 5, jumping: 3, reactions: 3,
    slidingTackle: 3, composure: 2, pace: 3, acceleration: 2, passing: 2, aggression: 2, firstTouch: 1,
  },
  LB: FULL_BACK,
  RB: FULL_BACK,
  LWB: WING_BACK,
  RWB: WING_BACK,
  DM: {
    tackling: 5, interceptions: 5, passing: 5, reactions: 4, marking: 4, stamina: 5, longPassing: 3,
    firstTouch: 3, strength: 3, composure: 3, vision: 2, aggression: 3, slidingTackle: 1, pace: 1,
  },
  CM: {
    passing: 6, longPassing: 4, reactions: 4, firstTouch: 5, vision: 5, stamina: 5, composure: 3,
    tackling: 3, interceptions: 3, dribbling: 3, offTheBall: 2, longShots: 2, aggression: 1, pace: 1,
  },
  AM: {
    passing: 5, vision: 6, firstTouch: 5, dribbling: 5, reactions: 3, offTheBall: 4, composure: 3, curve: 1,
    finishing: 3, longShots: 3, acceleration: 2, agility: 3, balance: 1, pace: 2, stamina: 1,
  },
  LM: WIDE_MID,
  RM: WIDE_MID,
  LW: WINGER,
  RW: WINGER,
  ST: {
    finishing: 8, offTheBall: 6, composure: 3, firstTouch: 4, pace: 4, acceleration: 4, heading: 3, shotPower: 4,
    strength: 3, dribbling: 3, reactions: 3, jumping: 1, longShots: 2, volleys: 1, agility: 1, passing: 1,
  },
};
export const ALL_POSITIONS = Object.keys(POSITION_WEIGHTS) as Position[];

/** Flattened once: overall() runs millions of times in a soak test. */
const COMPILED = Object.fromEntries(
  ALL_POSITIONS.map((pos) => {
    const entries = Object.entries(POSITION_WEIGHTS[pos]) as [AttributeKey, number][];
    const total = entries.reduce((s, [, w]) => s + w, 0);
    return [pos, entries.map(([k, w]) => [k, w / total] as const)];
  }),
) as unknown as Record<Position, readonly (readonly [AttributeKey, number])[]>;

/** Unrounded rating from attributes alone, as if the position were natural. */
export function rawOverall(attributes: Attributes, position: Position): number {
  let sum = 0;
  for (const [key, w] of COMPILED[position]) sum += attributes[key] * w;
  return sum;
}

/** 1.0 when natural (20), 0.8 when the position is completely unknown (1 or missing). */
export function familiarityFactor(familiarity: number | undefined): number {
  const f = Math.min(20, Math.max(1, familiarity ?? 1));
  return 0.8 + (0.2 * (f - 1)) / 19;
}

export function overall(player: Player, position: Position = player.primaryPosition): number {
  const raw = rawOverall(player.attributes, position) * familiarityFactor(player.positions[position]);
  return Math.min(99, Math.max(1, Math.round(raw)));
}

export function bestPositions(player: Player, count = 3): Position[] {
  const score = (p: Position) =>
    rawOverall(player.attributes, p) * familiarityFactor(player.positions[p]);
  return ALL_POSITIONS.map((p) => ({ p, s: score(p) }))
    .sort((a, b) => b.s - a.s)
    .slice(0, count)
    .map((x) => x.p);
}

export type HeadlineKey =
  | 'pace' | 'shooting' | 'passing' | 'dribbling' | 'defending' | 'physical'
  | 'gkDiving' | 'gkHandling' | 'gkKicking' | 'gkReflexes' | 'gkSpeed' | 'gkPositioning';

/** What each headline score is made of; the weights add up to 100. */
const HEADLINES: Readonly<Record<HeadlineKey, Weights>> = {
  pace: { acceleration: 45, pace: 55 },
  shooting: { offTheBall: 5, finishing: 45, shotPower: 20, longShots: 20, volleys: 5, penalties: 5 },
  passing: { vision: 20, crossing: 20, setPieces: 5, passing: 35, longPassing: 15, curve: 5 },
  dribbling: { agility: 10, balance: 5, reactions: 5, firstTouch: 30, dribbling: 45, composure: 5 },
  defending: { interceptions: 20, heading: 10, marking: 30, tackling: 30, slidingTackle: 10 },
  physical: { jumping: 5, stamina: 25, strength: 50, aggression: 20 },
  gkDiving: { gkDiving: 100 }, gkHandling: { gkHandling: 100 }, gkKicking: { gkKicking: 100 },
  gkReflexes: { gkReflexes: 100 }, gkSpeed: { acceleration: 45, pace: 55 }, gkPositioning: { gkPositioning: 100 },
};

/** Six scores that sum a player up at a glance; goalkeepers have their own six. */
export function headline(attributes: Attributes, isKeeper: boolean): { key: HeadlineKey; value: number }[] {
  return (Object.keys(HEADLINES) as HeadlineKey[]).filter((key) => key.startsWith('gk') === isKeeper).map((key) => ({
    key,
    value: Math.round((Object.entries(HEADLINES[key]) as [AttributeKey, number][]).reduce((s, [k, w]) => s + attributes[k] * w, 0) / 100),
  }));
}

export const ratings: Ratings = { overall, bestPositions };

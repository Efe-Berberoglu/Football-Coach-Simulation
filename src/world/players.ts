/**
 * Procedural player creation and career age-ability curve.
 * Used for starting-world squads, yearly regens, and academy youth intakes.
 */

import { ageOn } from '../core/calendar';
import { hashSeed } from '../core/rng';
import type { Rng } from '../core/rng';
import type {
  AttributeKey,
  Attributes,
  Foot,
  GameDate,
  Id,
  Personality,
  Player,
  Position,
} from '../core/types';
import { overall, POSITION_WEIGHTS, rawOverall } from '../engine/ratings';
import { DERIVED_KEYS, addDerived, footSkills } from './attributes';
import { personName } from './names';
import type { NameStyle } from './names';

/** Development timing profile relative to a position's standard peak window. */
export type Curve = 'early' | 'normal' | 'late';

/** Input parameters required to generate a player on a given in-game date. */
export interface PlayerSpec {
  id: Id;
  nationId: Id;
  style: NameStyle;
  birthDate: GameDate;
  date: GameDate;
  position: Position;
  ability: number;
  potential: number;
}

type AttributeOffsets = Partial<Record<AttributeKey, number>>;

interface Archetype {
  readonly name: string;
  readonly offsets: AttributeOffsets;
  readonly heightDelta?: number;
}

interface HeightSpec {
  readonly mean: number;
  readonly sd: number;
  readonly min: number;
  readonly max: number;
}

const PEAK_WINDOWS: Readonly<Record<Position, readonly [number, number]>> = {
  ST: [25, 27],
  LW: [25, 27],
  RW: [25, 27],
  DM: [25, 28],
  CM: [25, 28],
  AM: [25, 28],
  LM: [25, 28],
  RM: [25, 28],
  LB: [27, 29],
  RB: [27, 29],
  LWB: [27, 29],
  RWB: [27, 29],
  CB: [29, 31],
  GK: [29, 31],
};

const CURVE_SHIFT: Readonly<Record<Curve, number>> = {
  early: 1.5,
  normal: 0,
  late: -1.5,
};

/**
 * Offsets below peak for effective ages 16..23.
 * Max step is 3.9/yr so yearly deltas stay strictly below 4 across all ages and curves.
 */
const PRE_PEAK_OFFSETS: readonly number[] = [
  -20.8, // 16
  -16.9, // 17
  -13.0, // 18
  -9.5,  // 19
  -6.4,  // 20
  -4.6,  // 21
  -3.2,  // 22
  -2.0,  // 23
];

const OUTFIELD_TECH_KEYS: readonly AttributeKey[] = [
  'finishing',
  'longShots',
  'passing',
  'vision',
  'crossing',
  'dribbling',
  'firstTouch',
  'heading',
  'tackling',
  'marking',
  'setPieces',
];

const MENTAL_KEYS: readonly AttributeKey[] = [
  'composure',
  'reactions',
  'interceptions',
  'offTheBall',
  'aggression',
];

const PHYSICAL_KEYS: readonly AttributeKey[] = [
  'pace',
  'acceleration',
  'stamina',
  'strength',
  'agility',
  'jumping',
];

const GK_KEYS: readonly AttributeKey[] = [
  'gkReflexes',
  'gkHandling',
  'gkPositioning',
  'gkDiving',
  'gkKicking',
];

const OUTFIELD_ACTIVE_KEYS: readonly AttributeKey[] = [
  ...OUTFIELD_TECH_KEYS,
  ...MENTAL_KEYS,
  ...PHYSICAL_KEYS,
  ...DERIVED_KEYS,
];

const GK_ACTIVE_KEYS: readonly AttributeKey[] = [
  ...GK_KEYS,
  ...MENTAL_KEYS,
  ...PHYSICAL_KEYS,
];

const ALL_ATTRIBUTE_KEYS: readonly AttributeKey[] = [
  ...OUTFIELD_TECH_KEYS,
  ...MENTAL_KEYS,
  ...PHYSICAL_KEYS,
  ...DERIVED_KEYS,
  ...GK_KEYS,
];

const GK_OUTFIELD_TECH_BASE: Readonly<Record<string, number>> = {
  finishing: 15,
  longShots: 16,
  passing: 28,
  vision: 23,
  crossing: 16,
  dribbling: 18,
  firstTouch: 25,
  heading: 20,
  tackling: 17,
  marking: 16,
  setPieces: 16,
};

const FULL_BACK_BASE: AttributeOffsets = {
  tackling: 2, marking: 1, interceptions: 1, pace: 3, acceleration: 2, stamina: 3,
  crossing: 1, passing: -1, reactions: 0, dribbling: -3, firstTouch: -2,
  strength: -2, agility: 0, composure: -3, heading: -6, jumping: -5, aggression: -2,
  offTheBall: -5, vision: -8, setPieces: -12, longShots: -14, finishing: -20,
};

const WING_BACK_BASE: AttributeOffsets = {
  pace: 4, acceleration: 3, stamina: 5, crossing: 3, dribbling: 1,
  tackling: 0, passing: 0, firstTouch: 0, interceptions: -1, marking: -4, offTheBall: 0,
  reactions: -1, agility: 1, composure: -3, vision: -5, strength: -4, aggression: -4,
  heading: -10, jumping: -8, setPieces: -10, longShots: -12, finishing: -16,
};

const WIDE_MID_BASE: AttributeOffsets = {
  crossing: 3, pace: 3, acceleration: 3, stamina: 3, dribbling: 2, 
  passing: 1, firstTouch: 1, offTheBall: 1, reactions: 0, agility: 2, vision: -2,
  composure: -2, finishing: -6, longShots: -5, setPieces: -4, tackling: -8,
  interceptions: -6, marking: -12, strength: -8, aggression: -8, 
  heading: -15, jumping: -10,
};

const WINGER_BASE: AttributeOffsets = {
  dribbling: 4, pace: 4, acceleration: 4, agility: 3, firstTouch: 2, crossing: 2,
  offTheBall: 2, finishing: 1, passing: -1, vision: -2, composure: -1, reactions: -2,
  longShots: -1, stamina: 0, setPieces: -4, strength: -10, jumping: -8,
  aggression: -14, heading: -16, interceptions: -20, tackling: -26, marking: -30,
};

const BASE_OFFSETS: Readonly<Record<Position, AttributeOffsets>> = {
  GK: {
    gkReflexes: 2, gkHandling: 1, gkPositioning: 1, gkDiving: 2, gkKicking: -3,
    reactions: 0, composure: 0, interceptions: 2, aggression: -8,
    offTheBall: -25, jumping: 3, agility: 1, strength: 1, stamina: -10, pace: -18, acceleration: -16,
  },
  CB: {
    marking: 4, tackling: 4, interceptions: 3, heading: 4, strength: 4, jumping: 3,
    reactions: 1, composure: 0, aggression: 2, passing: -5, firstTouch: -6,
    pace: -4, acceleration: -6, stamina: -3, agility: -10, vision: -15,
    dribbling: -18, longShots: -22, offTheBall: -22, crossing: -24, setPieces: -24, finishing: -30,
  },
  LB: FULL_BACK_BASE,
  RB: FULL_BACK_BASE,
  LWB: WING_BACK_BASE,
  RWB: WING_BACK_BASE,
  DM: {
    tackling: 3, interceptions: 3, passing: 2, reactions: 2, marking: 2, 
    stamina: 3, strength: 2, composure: 1, aggression: 2, firstTouch: 0, vision: -2,
    heading: -3, jumping: -4, pace: -6, acceleration: -6, agility: -6,
    dribbling: -7, longShots: -8, offTheBall: -10, setPieces: -10, crossing: -15, finishing: -20,
  },
  CM: {
    passing: 3, reactions: 2, firstTouch: 2, vision: 1, stamina: 3, 
    composure: 1, tackling: -2, interceptions: -1, dribbling: 0, offTheBall: -1, longShots: -2,
    marking: -5, strength: -3, pace: -3, acceleration: -2, agility: -1, crossing: -6,
    setPieces: -4, aggression: -4, heading: -10, jumping: -8, finishing: -10,
  },
  AM: {
    vision: 4, passing: 3, firstTouch: 3, dribbling: 3, composure: 2, reactions: 2,
    offTheBall: 2, agility: 2, finishing: -1, longShots: 1, acceleration: 1, pace: -1,
    crossing: -3, setPieces: 1, stamina: -3, strength: -10, 
    jumping: -12, aggression: -14, heading: -16, interceptions: -16, tackling: -22, marking: -26,
  },
  LM: WIDE_MID_BASE,
  RM: WIDE_MID_BASE,
  LW: WINGER_BASE,
  RW: WINGER_BASE,
  ST: {
    finishing: 5, offTheBall: 4, composure: 3, firstTouch: 2, pace: 2, acceleration: 2,
    heading: 1, strength: 1, jumping: 0, dribbling: 0, reactions: 0, longShots: -1,
    agility: -1, passing: -6, vision: -8, stamina: -3, aggression: -4,
    setPieces: -10, crossing: -14, interceptions: -24, tackling: -32, marking: -36,
  },
};

const FULL_BACK_ARCHETYPES: readonly Archetype[] = [
  {
    name: 'defensive',
    heightDelta: 2,
    offsets: { tackling: 5, marking: 5, interceptions: 4, strength: 5, heading: 4, crossing: -5, dribbling: -5, offTheBall: -5 },
  },
  {
    name: 'attacking',
    heightDelta: -1,
    offsets: { crossing: 6, pace: 5, acceleration: 5, dribbling: 5, stamina: 4, offTheBall: 5, marking: -5, strength: -4 },
  },
  {
    name: 'inverted',
    offsets: { passing: 6, firstTouch: 5, vision: 6, reactions: 4, composure: 5, crossing: -4, pace: -4 },
  },
];

const WING_BACK_ARCHETYPES: readonly Archetype[] = [
  {
    name: 'overlapping',
    offsets: { pace: 5, acceleration: 5, stamina: 5, crossing: 5, offTheBall: 4, marking: -4, strength: -4 },
  },
  {
    name: 'technical',
    heightDelta: -2,
    offsets: { dribbling: 6, firstTouch: 5, passing: 5, vision: 5, agility: 5, composure: 4, tackling: -4, strength: -5 },
  },
  {
    name: 'complete',
    heightDelta: 1,
    offsets: { tackling: 4, interceptions: 4, stamina: 4, crossing: 4, reactions: 4, strength: 4, dribbling: -4 },
  },
];

const WIDE_MID_ARCHETYPES: readonly Archetype[] = [
  {
    name: 'classic',
    heightDelta: -1,
    offsets: { crossing: 6, pace: 5, acceleration: 5, dribbling: 5, agility: 4, tackling: -5, interceptions: -4 },
  },
  {
    name: 'widePlaymaker',
    offsets: { passing: 6, vision: 7, firstTouch: 5, reactions: 5, composure: 5, setPieces: 6, pace: -5, tackling: -4 },
  },
  {
    name: 'workhorse',
    heightDelta: 1,
    offsets: { stamina: 6, tackling: 6, interceptions: 5, strength: 5, dribbling: -4, finishing: -4 },
  },
];

const WINGER_ARCHETYPES: readonly Archetype[] = [
  {
    name: 'invertedForward',
    offsets: { finishing: 6, longShots: 6, dribbling: 4, offTheBall: 5, composure: 4, acceleration: 4, crossing: -5 },
  },
  {
    name: 'touchline',
    heightDelta: -2,
    offsets: { crossing: 6, pace: 6, acceleration: 5, dribbling: 5, agility: 5, stamina: 4, finishing: -5, strength: -5 },
  },
  {
    name: 'wideCreator',
    offsets: { vision: 6, passing: 6, firstTouch: 5, reactions: 5, crossing: 4, setPieces: 6, pace: -4, strength: -4 },
  },
];

const ARCHETYPES: Readonly<Record<Position, readonly Archetype[]>> = {
  GK: [
    {
      name: 'shotStopper',
      offsets: { gkReflexes: 6, gkDiving: 5, agility: 5, gkKicking: -5 },
    },
    {
      name: 'sweeperKeeper',
      heightDelta: -2,
      offsets: { gkKicking: 7, pace: 6, acceleration: 6, composure: 5, reactions: 4, passing: 6, firstTouch: 5, gkHandling: -4 },
    },
    {
      name: 'commanding',
      heightDelta: 3,
      offsets: { gkPositioning: 5, gkHandling: 5, jumping: 5, strength: 5, composure: 4, agility: -4 },
    },
  ],
  CB: [
    {
      name: 'stopper',
      heightDelta: 2,
      offsets: { tackling: 5, marking: 5, aggression: 7, strength: 6, heading: 5, jumping: 5, passing: -5, dribbling: -5, vision: -5 },
    },
    {
      name: 'ballPlaying',
      offsets: { passing: 8, firstTouch: 6, composure: 6, vision: 7, reactions: 4, dribbling: 5, aggression: -5, strength: -4 },
    },
    {
      name: 'cover',
      heightDelta: -2,
      offsets: { pace: 6, acceleration: 6, interceptions: 5, reactions: 5, agility: 5, marking: 4, heading: -5, strength: -5 },
    },
  ],
  LB: FULL_BACK_ARCHETYPES,
  RB: FULL_BACK_ARCHETYPES,
  LWB: WING_BACK_ARCHETYPES,
  RWB: WING_BACK_ARCHETYPES,
  DM: [
    {
      name: 'destroyer',
      offsets: { tackling: 6, marking: 5, aggression: 7, strength: 6, stamina: 4, vision: -6, dribbling: -5, longShots: -5 },
    },
    {
      name: 'anchor',
      heightDelta: 2,
      offsets: { interceptions: 6, reactions: 5, composure: 5, marking: 5, heading: 5, strength: 5, pace: -5, dribbling: -5 },
    },
    {
      name: 'deepPlaymaker',
      heightDelta: -1,
      offsets: { passing: 7, vision: 7, firstTouch: 6, composure: 5, reactions: 4, longShots: 5, setPieces: 6, aggression: -6, tackling: -4 },
    },
  ],
  CM: [
    {
      name: 'boxToBox',
      offsets: { stamina: 6, offTheBall: 5, tackling: 4, strength: 4, pace: 4, finishing: 5, vision: -4 },
    },
    {
      name: 'playmaker',
      heightDelta: -2,
      offsets: { passing: 6, vision: 7, firstTouch: 5, composure: 5, reactions: 4, dribbling: 4, setPieces: 6, tackling: -5, strength: -5 },
    },
    {
      name: 'ballWinner',
      heightDelta: 1,
      offsets: { tackling: 7, marking: 6, aggression: 6, stamina: 5, interceptions: 5, finishing: -6, dribbling: -5 },
    },
    {
      name: 'mezzala',
      heightDelta: -1,
      offsets: { dribbling: 6, offTheBall: 6, acceleration: 5, agility: 5, longShots: 5, finishing: 4, crossing: 4, marking: -6, interceptions: -4 },
    },
  ],
  AM: [
    {
      name: 'creator',
      offsets: { vision: 6, passing: 6, firstTouch: 5, composure: 5, reactions: 5, setPieces: 6, finishing: -4, pace: -4 },
    },
    {
      name: 'shadowStriker',
      offsets: { finishing: 7, offTheBall: 6, acceleration: 5, pace: 5, composure: 5, longShots: 5, passing: -4, vision: -4 },
    },
    {
      name: 'dribbler',
      heightDelta: -2,
      offsets: { dribbling: 7, agility: 6, acceleration: 6, firstTouch: 5, longShots: 4, strength: -5, },
    },
  ],
  LM: WIDE_MID_ARCHETYPES,
  RM: WIDE_MID_ARCHETYPES,
  LW: WINGER_ARCHETYPES,
  RW: WINGER_ARCHETYPES,
  ST: [
    {
      name: 'poacher',
      heightDelta: -1,
      offsets: { finishing: 6, offTheBall: 6, composure: 6, firstTouch: 4, acceleration: 4, passing: -5, strength: -4, longShots: -5 },
    },
    {
      name: 'target',
      heightDelta: 5,
      offsets: { heading: 8, strength: 8, jumping: 7, firstTouch: 4, composure: 4, finishing: 4, pace: -7, acceleration: -7, agility: -6, dribbling: -5 },
    },
    {
      name: 'runner',
      heightDelta: -2,
      offsets: { pace: 7, acceleration: 7, offTheBall: 5, stamina: 6, agility: 5, heading: -6, strength: -6 },
    },
    {
      name: 'complete',
      heightDelta: 1,
      offsets: { dribbling: 5, passing: 6, vision: 5, longShots: 5, firstTouch: 5, reactions: 4, finishing: 4, jumping: -4 },
    },
  ],
};

const HEIGHT_SPECS: Readonly<Record<Position, HeightSpec>> = {
  GK: { mean: 190, sd: 4.5, min: 178, max: 204 },
  CB: { mean: 187, sd: 4.5, min: 175, max: 201 },
  ST: { mean: 183, sd: 5.5, min: 168, max: 200 },
  DM: { mean: 182, sd: 4.5, min: 170, max: 196 },
  CM: { mean: 180, sd: 4.5, min: 167, max: 194 },
  LB: { mean: 179, sd: 4.5, min: 166, max: 192 },
  RB: { mean: 179, sd: 4.5, min: 166, max: 192 },
  LWB: { mean: 178, sd: 4.5, min: 166, max: 191 },
  RWB: { mean: 178, sd: 4.5, min: 166, max: 191 },
  AM: { mean: 177, sd: 4.5, min: 164, max: 191 },
  LM: { mean: 177, sd: 4.5, min: 164, max: 191 },
  RM: { mean: 177, sd: 4.5, min: 164, max: 191 },
  LW: { mean: 176, sd: 4.5, min: 163, max: 190 },
  RW: { mean: 176, sd: 4.5, min: 163, max: 190 },
};

const SECONDARY_CANDIDATES: Readonly<Record<Position, readonly Position[]>> = {
  GK: [],
  CB: ['DM', 'RB', 'LB'],
  LB: ['LWB', 'CB', 'LM', 'RB'],
  RB: ['RWB', 'CB', 'RM', 'LB'],
  LWB: ['LB', 'LM', 'LW', 'RWB'],
  RWB: ['RB', 'RM', 'RW', 'LWB'],
  DM: ['CM', 'CB', 'AM'],
  CM: ['DM', 'AM', 'LM', 'RM'],
  AM: ['CM', 'LW', 'RW', 'ST', 'LM', 'RM'],
  LM: ['LW', 'LWB', 'CM', 'RM', 'AM'],
  RM: ['RW', 'RWB', 'CM', 'LM', 'AM'],
  LW: ['LM', 'RW', 'ST', 'AM'],
  RW: ['RM', 'LW', 'ST', 'AM'],
  ST: ['LW', 'RW', 'AM'],
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function clampInt(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Math.round(value)));
}

/** Deterministically maps a player id to a development curve (25% early, 50% normal, 25% late). */
export function curveOf(playerId: Id): Curve {
  const [h] = hashSeed(playerId);
  const bucket = h >>> 30;
  if (bucket === 0) return 'early';
  if (bucket === 3) return 'late';
  return 'normal';
}

function prePeakOffset(effectiveAge: number, peakStart: number): number {
  if (effectiveAge <= 16) {
    return -20.8 - 3.9 * (16 - effectiveAge);
  }
  if (effectiveAge <= 23) {
    const idx = Math.min(6, Math.floor(effectiveAge) - 16);
    const frac = effectiveAge - (16 + idx);
    const a = PRE_PEAK_OFFSETS[idx] ?? -20.8;
    const b = PRE_PEAK_OFFSETS[idx + 1] ?? -2.0;
    return a + (b - a) * frac;
  }
  const span = Math.max(1, peakStart - 23);
  const u = (effectiveAge - 23) / span;
  return -2.0 * Math.pow(1 - u, 1.5);
}

/**
 * Expected overall at `age` for a player whose peak overall is `peak`.
 * Smooth across all ages with yearly changes strictly below 4.
 */
export function ageAbility(peak: number, age: number, position: Position, curve: Curve): number {
  const [peakStart, peakEnd] = PEAK_WINDOWS[position];
  const effectiveAge = age + CURVE_SHIFT[curve];

  let delta = 0;
  if (effectiveAge < peakStart) {
    delta = prePeakOffset(effectiveAge, peakStart);
  } else if (effectiveAge > peakEnd) {
    const past = effectiveAge - peakEnd;
    if (past <= 4) {
      delta = -(0.5 * past + 0.1875 * past * past);
    } else {
      delta = -(5 + 2 * (past - 4));
    }
  }

  return clamp(peak + delta, 1, 99);
}

/** How much a player of this age normally still improves before the peak years. */
export function growthLeft(age: number, position: Position, curve: Curve): number {
  const effectiveAge = age + CURVE_SHIFT[curve];
  const peakStart = PEAK_WINDOWS[position][0];
  return effectiveAge < peakStart ? -prePeakOffset(effectiveAge, peakStart) : 0;
}

/** The ceiling sits this far above the peak an ordinary career leads to, so most players never reach it. */
export function headroom(age: number, position: Position, curve: Curve): number {
  return 0.35 * growthLeft(age, position, curve);
}

function ageAttributeShift(key: AttributeKey, age: number): number {
  const youth = clamp(25 - age, 0, 10);
  const veteran = clamp(age - 28, 0, 14);
  const mentalDelta = clamp(age - 25, -10, 9);

  switch (key) {
    case 'pace':
    case 'acceleration':
      return 0.75 * youth - 2.0 * veteran;
    case 'agility':
      return 0.65 * youth - 1.5 * veteran;
    case 'stamina':
      return 0.65 * youth - 1.4 * veteran;
    case 'jumping':
      return 0.45 * youth - 1.1 * veteran;
    case 'strength':
      return 0.15 * youth - 0.5 * veteran;
    case 'composure':
    case 'reactions':
    case 'interceptions':
      return 1.0 * mentalDelta;
    case 'offTheBall':
      return 0.6 * mentalDelta;
    default:
      return 0;
  }
}

function generateFoot(position: Position, rng: Rng): Foot {
  const r = rng.next();
  if (position === 'LB' || position === 'LWB' || position === 'LM') {
    if (r < 0.80) return 'L';
    if (r < 0.92) return 'R';
    return 'B';
  }
  if (position === 'LW') {
    if (r < 0.68) return 'L';
    if (r < 0.90) return 'R';
    return 'B';
  }
  if (position === 'RB' || position === 'RWB' || position === 'RM') {
    if (r < 0.85) return 'R';
    if (r < 0.92) return 'L';
    return 'B';
  }
  if (position === 'RW') {
    if (r < 0.75) return 'R';
    if (r < 0.92) return 'L';
    return 'B';
  }
  if (r < 0.73) return 'R';
  if (r < 0.92) return 'L';
  return 'B';
}

function generatePositions(
  primary: Position,
  foot: Foot,
  rng: Rng,
): Partial<Record<Position, number>> {
  const positions: Partial<Record<Position, number>> = { [primary]: 20 };
  if (primary === 'GK') return positions;

  const baseCandidates = SECONDARY_CANDIDATES[primary];
  const candidates =
    primary === 'CB' && foot === 'L'
      ? (['DM', 'LB', 'RB'] as const)
      : baseCandidates;

  const roll = rng.next();
  const desired = roll < 0.25 ? 0 : roll < 0.65 ? 1 : roll < 0.90 ? 2 : 3;
  const count = Math.min(desired, candidates.length);
  const pool = [...candidates];

  for (let i = 0; i < count; i++) {
    const chosen = rng.weighted(pool, (pos) => {
      const idx = pool.indexOf(pos);
      return Math.max(1, pool.length - idx);
    });
    positions[chosen] = rng.int(10, 18);
    const removeIdx = pool.indexOf(chosen);
    if (removeIdx >= 0) pool.splice(removeIdx, 1);
  }

  return positions;
}

function generatePersonality(rng: Rng): Personality {
  const roll = (): number => rng.normalInt(11, 3.5, 1, 20);
  return {
    professionalism: roll(),
    ambition: roll(),
    loyalty: roll(),
    temperament: roll(),
    consistency: roll(),
    bigMatch: roll(),
    injuryProneness: roll(),
  };
}

function reputationFromAbility(ability: number): number {
  const x = Math.max(0, ability - 45);
  return clampInt(1 + 1.8075 * x + 0.0061 * x * x, 1, 100);
}

function buildAttributes(get: (key: AttributeKey) => number): Attributes {
  const attributes = {} as Attributes;
  for (const key of ALL_ATTRIBUTE_KEYS) attributes[key] = get(key);
  return attributes;
}
function generateRawAttributes(
  position: Position,
  targetAbility: number,
  age: number,
  archetype: Archetype,
  rng: Rng,
): Attributes {
  const isGk = position === 'GK';
  const base = BASE_OFFSETS[position];
  const arch = archetype.offsets;

  const attributes = buildAttributes((key) => {
    if (isGk && OUTFIELD_TECH_KEYS.includes(key)) {
      const techBase = GK_OUTFIELD_TECH_BASE[key] ?? 18;
      const mean = techBase + (arch[key] ?? 0) + (targetAbility - 65) * 0.15;
      return rng.normalInt(mean, 4, 10, 40);
    }
    if (!isGk && GK_KEYS.includes(key)) {
      return rng.normalInt(8, 3, 3, 15);
    }
    const mean = targetAbility + (base[key] ?? 0) + (arch[key] ?? 0) + ageAttributeShift(key, age);
    return rng.normalInt(mean, 5, 1, 99);
  });
  addDerived(attributes, rng);
  return attributes;
}

function calibrateAttributes(player: Player, targetAbility: number, rng: Rng): void {
  const position = player.primaryPosition;
  const attrs = player.attributes;
  const activeKeys = position === 'GK' ? GK_ACTIVE_KEYS : OUTFIELD_ACTIVE_KEYS;
  const weights = POSITION_WEIGHTS[position];
  const weightedKeys: AttributeKey[] = [];
  for (const key of ALL_ATTRIBUTE_KEYS) {
    if (weights[key] !== undefined) weightedKeys.push(key);
  }

  for (let iter = 0; iter < 30; iter++) {
    if (overall(player) === targetAbility) return;
    const raw = rawOverall(attrs, position);
    const diff = targetAbility - raw;
    if (Math.abs(diff) < 1) break;
    const step = diff > 0 ? Math.max(1, Math.floor(diff)) : Math.min(-1, Math.ceil(diff));
    let changed = false;
    for (const key of activeKeys) {
      const prev = attrs[key];
      const next = clampInt(prev + step, 1, 99);
      if (next !== prev) {
        attrs[key] = next;
        changed = true;
      }
    }
    if (!changed) break;
  }

  const order = rng.shuffle([...weightedKeys]);
  let cursor = 0;
  for (let iter = 0; iter < 1500; iter++) {
    const current = overall(player);
    if (current === targetAbility) return;
    const dir = current < targetAbility ? 1 : -1;
    let moved = false;
    for (let k = 0; k < order.length; k++) {
      const key = order[(cursor + k) % order.length];
      if (key === undefined) continue;
      const prev = attrs[key];
      const next = prev + dir;
      if (next >= 1 && next <= 99) {
        attrs[key] = next;
        cursor = (cursor + k + 1) % order.length;
        moved = true;
        break;
      }
    }
    if (!moved) break;
  }
}

/**
 * Generates a complete uncontracted player matching `spec`, with attributes
 * calibrated so `overall(player)` equals `round(spec.ability)` clamped to 20..95.
 */
export function createPlayer(spec: PlayerSpec, rng: Rng): Player {
  const targetAbility = clampInt(Math.round(spec.ability), 20, 95);
  const potential = clampInt(Math.max(targetAbility, Math.round(spec.potential)), 1, 97);
  const age = ageOn(spec.birthDate, spec.date);
  const { firstName, lastName } = personName(spec.style, rng);

  const archetype = rng.pick(ARCHETYPES[spec.position]);
  const heightSpec = HEIGHT_SPECS[spec.position];
  const heightCm = rng.normalInt(
    heightSpec.mean + (archetype.heightDelta ?? 0),
    heightSpec.sd,
    heightSpec.min,
    heightSpec.max,
  );

  const foot = generateFoot(spec.position, rng);
  const positions = generatePositions(spec.position, foot, rng);
  const attributes = generateRawAttributes(spec.position, targetAbility, age, archetype, rng);

  const player: Player = {
    id: spec.id,
    firstName,
    lastName,
    nationId: spec.nationId,
    birthDate: spec.birthDate,
    heightCm,
    foot,
    positions,
    primaryPosition: spec.position,
    attributes,
    ...footSkills(attributes, spec.position, foot, rng),
    potential,
    personality: generatePersonality(rng),
    condition: {
      fitness: 100,
      sharpness: 70,
      morale: 60,
      form: 0,
      suspendedMatches: 0,
      yellowCards: 0,
    },
    value: 0,
    reputation: reputationFromAbility(targetAbility),
    seasonStats: {},
    history: [],
    promises: [],
  };

  calibrateAttributes(player, targetAbility, rng);
  return player;
}

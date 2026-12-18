/**
 * Procedural world generator: creates nations, divisions, domestic cups, clubs,
 * squads, youth academies, staff, contracts, finances, free agents, and season fixtures.
 */

import { roundCount } from '../career/cup';
import { setupSeason } from '../career/season';
import { fairWage, marketValue, roundMoney } from '../career/valuation';
import type { NationConfig, WorldConfig, WorldGenerator } from '../core/api';
import { fromYMD, seasonEnd, seasonOf, seasonStart } from '../core/calendar';
import { Rng } from '../core/rng';
import { SCHEMA_VERSION } from '../core/types';
import type {
  BadgeSpec,
  Club,
  ClubFinances,
  Competition,
  Contract,
  CupRules,
  GameDate,
  GameState,
  Id,
  Lang,
  LeagueRules,
  Nation,
  Player,
  Position,
  SquadRole,
  StaffMember,
  StaffRole,
  Tactics,
} from '../core/types';
import { FORMATION_IDS } from '../engine/formations';
import { overall } from '../engine/ratings';
import {
  BADGE_SYMBOLS,
  NAME_STYLES,
  clubAbbr,
  clubName,
  personName,
  townName,
} from './names';
import type { NameStyle } from './names';
import { MORE_CUP_NAMES, MORE_LEAGUE_NAMES, MORE_STADIUM_PATTERNS } from './namesMore';
import { ageAbility, createPlayer, curveOf, headroom } from './players';
import type { Curve, PlayerSpec } from './players';

const DEFAULT_START_SEASON = 2026;
const FREE_AGENT_COUNT = 150;
const SQUAD_LIMIT = 30;
const HOME_ATTENDANCE_RATE = 0.8;
const HOME_NATIONAL_SHARE = 0.78;

const BADGE_SHAPES: readonly BadgeSpec['shape'][] = ['shield', 'circle', 'diamond', 'crest'];
const BADGE_PATTERNS: readonly BadgeSpec['pattern'][] = ['plain', 'stripes', 'halves', 'sash', 'quarters'];

/** Curated football kit palette spanning dark, saturated, and bright hues. */
const KIT_COLORS: readonly string[] = [
  '#C8102E', '#0033A0', '#006847', '#1B365D', '#6F263D', '#111827', '#4B2E83', '#005A70',
  '#B45309', '#D9531E', '#15803D', '#1D4ED8', '#991B1B', '#0F766E', '#7C2D12', '#312E81',
  '#FFFFFF', '#F5C518', '#EAB308', '#38BDF8', '#E2E8F0', '#FDE047', '#A3E635', '#93C5FD',
];

const STADIUM_PATTERNS: Readonly<Record<NameStyle, readonly string[]>> = {
  ...MORE_STADIUM_PATTERNS,
  turkish: ['{city} Stadyumu', '{city} Arena', '{city} Park', '{city} Stadı'],
  english: ['{city} Park', '{city} Stadium', '{city} Ground', '{city} Arena'],
  spanish: ['Estadio {city}', 'Campo {city}', '{city} Arena', 'Estadio Municipal de {city}'],
  portuguese: ['Estádio {city}', 'Parque {city}', '{city} Arena', 'Estádio Municipal de {city}'],
  german: ['{city}-Stadion', '{city}-Arena', '{city}-Park', 'Sportpark {city}'],
  french: ['Stade {city}', 'Parc {city}', '{city} Arena', 'Stade Municipal de {city}'],
};

const STAFF_ROLES: readonly StaffRole[] = [
  'assistant',
  'coach',
  'coach',
  'scout',
  'scout',
  'youthScout',
  'physio',
];

const STAFF_WAGE_FACTOR: Readonly<Record<StaffRole, number>> = {
  assistant: 1.25,
  coach: 0.9,
  scout: 0.85,
  youthScout: 0.8,
  physio: 0.85,
};

type SquadTier = 'starter' | 'rotation' | 'backup';

interface SquadSlotTemplate {
  readonly position: Position | 'WIDE_MID';
  readonly tier: SquadTier;
}

/** 25-player squad template: 3 GK, 5 CB, 2 LB, 2 RB, 2 DM, 4 CM, 1 AM, 1 LW, 1 RW, 1 LM/RM, 3 ST. */
const SQUAD_TEMPLATE: readonly SquadSlotTemplate[] = [
  // Starters (11)
  { position: 'GK', tier: 'starter' },
  { position: 'CB', tier: 'starter' },
  { position: 'CB', tier: 'starter' },
  { position: 'LB', tier: 'starter' },
  { position: 'RB', tier: 'starter' },
  { position: 'DM', tier: 'starter' },
  { position: 'CM', tier: 'starter' },
  { position: 'CM', tier: 'starter' },
  { position: 'LW', tier: 'starter' },
  { position: 'RW', tier: 'starter' },
  { position: 'ST', tier: 'starter' },
  // Rotation (7)
  { position: 'GK', tier: 'rotation' },
  { position: 'CB', tier: 'rotation' },
  { position: 'CB', tier: 'rotation' },
  { position: 'CM', tier: 'rotation' },
  { position: 'AM', tier: 'rotation' },
  { position: 'WIDE_MID', tier: 'rotation' },
  { position: 'ST', tier: 'rotation' },
  // Backup (7)
  { position: 'GK', tier: 'backup' },
  { position: 'CB', tier: 'backup' },
  { position: 'LB', tier: 'backup' },
  { position: 'RB', tier: 'backup' },
  { position: 'DM', tier: 'backup' },
  { position: 'CM', tier: 'backup' },
  { position: 'ST', tier: 'backup' },
];

const YOUNG_AGES: readonly (readonly [number, number])[] = [
  [17, 1], [18, 2], [19, 4], [20, 6], [21, 8],
];
const EMERGING_AGES: readonly (readonly [number, number])[] = [
  [22, 10], [23, 11], [24, 12],
];
const PRIME_AGES: readonly (readonly [number, number])[] = [
  [25, 13], [26, 13], [27, 13], [28, 12],
];
const EXPERIENCED_AGES: readonly (readonly [number, number])[] = [
  [29, 11], [30, 10], [31, 8],
];
const VETERAN_AGES: readonly (readonly [number, number])[] = [
  [32, 6], [33, 5], [34, 3], [35, 2], [36, 1],
];

const FREE_AGENT_POSITIONS: readonly (readonly [Position, number])[] = [
  ['GK', 3], ['CB', 5], ['LB', 2], ['RB', 2], ['DM', 2], ['CM', 4],
  ['AM', 1], ['LM', 1], ['RM', 1], ['LW', 1], ['RW', 1], ['ST', 3],
];

const CONTRACT_LONG_YEARS: readonly (readonly [number, number])[] = [
  [2, 25], [3, 28], [4, 20], [5, 12],
];

/** Real countries (public build: fictional clubs, leagues and people), top tier first. */
const REAL_NATIONS: readonly (Omit<NationConfig, 'name'> & { readonly names: Readonly<Record<Lang, string>> })[] = [
  { names: { tr: 'Türkiye', en: 'Türkiye' }, code: 'TUR', namePool: 'turkish', reputation: 72, youthRating: 13, divisions: 2, clubsPerDivision: 18, divisionSizes: [18, 20], moves: 3, domesticCup: true },
  { names: { tr: 'İngiltere', en: 'England' }, code: 'ENG', namePool: 'english', reputation: 88, youthRating: 16, divisions: 2, clubsPerDivision: 20, divisionSizes: [20, 24], moves: 3, domesticCup: true },
  { names: { tr: 'İspanya', en: 'Spain' }, code: 'ESP', namePool: 'spanish', reputation: 87, youthRating: 17, divisions: 2, clubsPerDivision: 20, divisionSizes: [20, 22], moves: 3, domesticCup: true },
  { names: { tr: 'İtalya', en: 'Italy' }, code: 'ITA', namePool: 'italian', reputation: 85, youthRating: 15, divisions: 2, clubsPerDivision: 20, moves: 3, domesticCup: true },
  { names: { tr: 'Almanya', en: 'Germany' }, code: 'GER', namePool: 'german', reputation: 84, youthRating: 16, divisions: 2, clubsPerDivision: 18, moves: 2, domesticCup: true },
  { names: { tr: 'Fransa', en: 'France' }, code: 'FRA', namePool: 'french', reputation: 81, youthRating: 17, divisions: 1, clubsPerDivision: 18, domesticCup: false },
  { names: { tr: 'Portekiz', en: 'Portugal' }, code: 'POR', namePool: 'portuguese', reputation: 76, youthRating: 16, divisions: 1, clubsPerDivision: 18, domesticCup: false },
  { names: { tr: 'Belçika', en: 'Belgium' }, code: 'BEL', namePool: 'dutch', reputation: 70, youthRating: 15, divisions: 1, clubsPerDivision: 16, domesticCup: false },
  { names: { tr: 'Yunanistan', en: 'Greece' }, code: 'GRE', namePool: 'greek', reputation: 64, youthRating: 12, divisions: 1, clubsPerDivision: 14, domesticCup: false },
  { names: { tr: 'Suudi Arabistan', en: 'Saudi Arabia' }, code: 'KSA', namePool: 'arabic', reputation: 68, youthRating: 10, divisions: 1, clubsPerDivision: 18, domesticCup: false },
  { names: { tr: 'ABD', en: 'USA' }, code: 'USA', namePool: 'american', reputation: 66, youthRating: 13, divisions: 1, clubsPerDivision: 30, meetings: 1, domesticCup: false },
];

/**
 * Default world: 11 real countries and 17 leagues with real club counts and promotion
 * links (M4.1). Clubs, leagues and people are generated and fictional.
 */
export function defaultWorldConfig(input: {
  seed: number;
  lang: Lang;
  managerName: string;
  startSeason?: number;
}): WorldConfig {
  const nations: NationConfig[] = REAL_NATIONS.map(({ names, ...rest }) => ({ ...rest, name: names[input.lang] }));

  return {
    seed: input.seed,
    startSeason: input.startSeason ?? DEFAULT_START_SEASON,
    lang: input.lang,
    managerName: input.managerName,
    nations,
    continentalCup: false,
  };
}

/** Allocates the next monotonic entity id with the given type prefix. */
export function nextId(state: GameState, prefix: string): Id {
  return `${prefix}_${++state.idCounter}`;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function clampInt(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Math.round(value)));
}

export function resolveNameStyle(pool: string): NameStyle {
  for (const style of NAME_STYLES) {
    if (style === pool) return style;
  }
  return 'english';
}

function nationCode(name: string): string {
  const letters = name.normalize('NFD').replace(/[^A-Za-z]/g, '').toUpperCase();
  return (letters.slice(0, 3) || 'NAT').padEnd(3, 'X');
}

function parseHexRgb(hex: string): readonly [number, number, number] {
  const r = Number.parseInt(hex.slice(1, 3), 16);
  const g = Number.parseInt(hex.slice(3, 5), 16);
  const b = Number.parseInt(hex.slice(5, 7), 16);
  return [r, g, b];
}

function relativeLuminance(rgb: readonly [number, number, number]): number {
  const toLinear = (c: number): number => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * toLinear(rgb[0]) + 0.7152 * toLinear(rgb[1]) + 0.0722 * toLinear(rgb[2]);
}

function contrastRatio(a: string, b: string): number {
  const la = relativeLuminance(parseHexRgb(a));
  const lb = relativeLuminance(parseHexRgb(b));
  const hi = Math.max(la, lb);
  const lo = Math.min(la, lb);
  return (hi + 0.05) / (lo + 0.05);
}

function rgbDistance(a: string, b: string): number {
  const [r1, g1, b1] = parseHexRgb(a);
  const [r2, g2, b2] = parseHexRgb(b);
  return Math.hypot(r1 - r2, g1 - g2, b1 - b2);
}

function pickKitColors(rng: Rng): { primary: string; secondary: string } {
  const primary = rng.pick(KIT_COLORS);
  const candidates = KIT_COLORS.filter(
    (c) => c !== primary && contrastRatio(primary, c) >= 3.0 && rgbDistance(primary, c) >= 160,
  );
  if (candidates.length > 0) {
    return { primary, secondary: rng.pick(candidates) };
  }
  let best = KIT_COLORS[0] ?? '#FFFFFF';
  let bestScore = -1;
  for (const c of KIT_COLORS) {
    if (c === primary) continue;
    const score = contrastRatio(primary, c);
    if (score > bestScore) {
      bestScore = score;
      best = c;
    }
  }
  return { primary, secondary: best };
}

/** Proper names in the nation's own language, so they need no translation. Top division first. */
const LEAGUE_NAMES: Readonly<Record<NameStyle, readonly [string, string]>> = {
  ...MORE_LEAGUE_NAMES,
  turkish: ['{n} Yıldız Ligi', '{n} Atılım Ligi'],
  english: ['{n} Crown League', '{n} Beacon League'],
  spanish: ['Liga Corona de {n}', 'Liga Faro de {n}'],
  portuguese: ['Liga Estrela de {n}', 'Liga Farol de {n}'],
  german: ['{n}-Kronenliga', '{n}-Sternliga'],
  french: ['Ligue Couronne de {n}', 'Ligue Étoile de {n}'],
};
const CUP_NAMES: Readonly<Record<NameStyle, string>> = {
  ...MORE_CUP_NAMES,
  turkish: '{n} Zafer Kupası',
  english: '{n} Shield',
  spanish: 'Copa de {n}',
  portuguese: 'Taça de {n}',
  german: '{n}-Pokal',
  french: 'Coupe de {n}',
};

function makeLeagueNames(nation: Nation, tier: number): { name: string; shortName: string } {
  const patterns = LEAGUE_NAMES[resolveNameStyle(nation.namePool)];
  const base = (patterns[tier - 1] ?? patterns[1]).replace('{n}', nation.name);
  return { name: tier > 2 ? `${base} ${tier}` : base, shortName: `${nationCode(nation.name)} ${tier}` };
}
function makeStadiumName(style: NameStyle, city: string, rng: Rng): string {
  const pattern = rng.pick(STADIUM_PATTERNS[style]);
  return pattern.replace('{city}', city);
}

function stadiumCapacity(reputation: number, rng: Rng): number {
  const t = clamp((reputation - 30) / 70, 0, 1);
  const base = 4_000 + 72_000 * t ** 1.55;
  const varied = base * rng.float(0.88, 1.12);
  const rounded = Math.round(varied / 500) * 500;
  return clampInt(rounded, 3_000, 85_000);
}

/**
 * Generates club reputations inside a division from strongest to weakest,
 * clustering a few contenders near the top of the table.
 */
/** Highest nation reputation a division's spread is built around; 80 + 18 = 98, under the club cap of 98. */
const MAX_DIVISION_ANCHOR = 80;
/** Top-tier spread around the anchor: the top three sit this far above it, the tail falls this far below +8. */
const TOP_OFFSET = 18;
const TAIL_DROP = 21;

/** The division's reputations before jitter, strongest first. */
function divisionBases(nationRep: number, tier: number, count: number): number[] {
  // Anchor strong nations below the reputation cap so their top clubs keep a real gap over the rest
  // instead of all clipping at 98 (M4.1: England, Spain and Italy are above 84).
  nationRep = Math.min(nationRep, MAX_DIVISION_ANCHOR);
  const topCluster = Math.min(3, count);
  const tailCount = Math.max(1, count - topCluster - 1);
  const bases: number[] = [];
  for (let i = 0; i < count; i++) {
    if (tier === 1) {
      const baseOffset = i < topCluster ? TOP_OFFSET - i * 1.5 : 8 - TAIL_DROP * ((i - topCluster) / tailCount);
      bases.push(nationRep + baseOffset);
    } else {
      const high = nationRep - 14 * (tier - 1);
      const low = nationRep - 14 * tier;
      bases.push(i < topCluster ? high - i * 0.8 : high - 3 - (high - 3 - low) * ((i - topCluster) / tailCount));
    }
  }
  return bases;
}

/**
 * Mean reputation a division is generated around. The season rollover pulls each league back
 * toward it, so the world keeps the standing it started with (DECISIONS 2026-12-18, soak drift).
 */
export function divisionAnchor(nationRep: number, tier: number, count: number): number {
  const bases = divisionBases(nationRep, tier, Math.max(1, count));
  return bases.reduce((s, b) => s + b, 0) / bases.length;
}

function divisionReputations(
  nationRep: number,
  tier: number,
  count: number,
  rng: Rng,
): number[] {
  const reps = divisionBases(nationRep, tier, count).map((base) => {
    const jitter = rng.int(-1, 1);
    return tier === 1 ? clampInt(base + jitter, 20, 98) : clampInt(base + jitter, 15, 95);
  });
  reps.sort((a, b) => b - a);
  return reps;
}

function makeTactics(rng: Rng): Tactics {
  return {
    formation: rng.pick(FORMATION_IDS),
    mentality: rng.int(2, 4),
    pressing: rng.int(2, 4),
    tempo: rng.int(2, 4),
    width: rng.int(2, 4),
    directness: rng.int(2, 4),
    defensiveLine: rng.int(2, 4),
  };
}

function makeAiProfile(
  reputation: number,
  youthFacility: number,
  rng: Rng,
): Club['aiProfile'] {
  const styles: readonly Club['aiProfile']['transferStyle'][] = ['youth', 'balanced', 'winNow'];
  const youthWeight = Math.max(1, 22 - (reputation - 50) * 0.25 + (youthFacility - 10) * 1.2);
  const winNowWeight = Math.max(1, 10 + (reputation - 60) * 0.6);
  const balancedWeight = 24;
  const weights: Record<Club['aiProfile']['transferStyle'], number> = {
    youth: youthWeight,
    balanced: balancedWeight,
    winNow: winNowWeight,
  };
  const transferStyle = rng.weighted(styles, (s) => weights[s]);
  const patienceMean = 14 - (reputation - 50) * 0.1;
  const patience = rng.normalInt(patienceMean, 3.5, 3, 19);
  return { transferStyle, patience };
}

function makeStaff(
  state: GameState,
  clubReputation: number,
  nationId: Id,
  style: NameStyle,
  allNationIds: readonly Id[],
  rng: Rng,
): StaffMember[] {
  const staff: StaffMember[] = [];
  const otherNations = allNationIds.filter((id) => id !== nationId);
  const meanAbility = 3 + (clubReputation / 100) * 15;

  for (const role of STAFF_ROLES) {
    const id = nextId(state, 's');
    const full = personName(style, rng);
    const ability = rng.normalInt(meanAbility, 2, 1, 20);
    const rawWage = 350 * Math.exp(0.16 * (ability - 6)) * STAFF_WAGE_FACTOR[role];
    const wage = Math.max(200, roundMoney(rawWage));
    const member: StaffMember = {
      id,
      name: `${full.firstName} ${full.lastName}`,
      role,
      ability,
      wage,
    };
    if (role === 'scout' || role === 'youthScout') {
      const known: Id[] = [nationId];
      if (role === 'scout' && otherNations.length > 0 && ability >= 11) {
        const extraCount = ability >= 16 ? Math.min(2, otherNations.length) : 1;
        const pool = rng.shuffle([...otherNations]);
        for (let i = 0; i < extraCount; i++) {
          const extra = pool[i];
          if (extra !== undefined) known.push(extra);
        }
      }
      member.knowledgeNationIds = known;
    }
    staff.push(member);
  }
  return staff;
}

/** Generates a birthDate whose exact age on 1 July `startSeason` is `age`. */
function randomBirthDate(startSeason: number, age: number, rng: Rng): GameDate {
  const earliest = fromYMD(startSeason - age - 1, 7, 2);
  const latest = fromYMD(startSeason - age, 7, 1);
  return rng.int(earliest, latest);
}

function pickWeightedValue<T>(entries: readonly (readonly [T, number])[], rng: Rng): T {
  return rng.weighted(entries, (entry) => entry[1])[0];
}

/** Detects whether the player's development curve still rises at any future age. */
function hasNotPeaked(peak: number, age: number, position: Position, curve: Curve): boolean {
  const current = ageAbility(peak, age, position, curve);
  for (let futureAge = age + 1; futureAge <= 35; futureAge++) {
    if (ageAbility(peak, futureAge, position, curve) > current + 0.05) {
      return true;
    }
  }
  return false;
}

/** Builds a stratified 25-player age pyramid (17..36, mean ~26.1) matched to squad tiers. */
function sampleSquadAges(rng: Rng): Record<SquadTier, number[]> {
  const young = Array.from({ length: 4 }, () => pickWeightedValue(YOUNG_AGES, rng));
  const emerging = Array.from({ length: 5 }, () => pickWeightedValue(EMERGING_AGES, rng));
  const prime = Array.from({ length: 9 }, () => pickWeightedValue(PRIME_AGES, rng));
  const experienced = Array.from({ length: 4 }, () => pickWeightedValue(EXPERIENCED_AGES, rng));
  const veteran = Array.from({ length: 3 }, () => pickWeightedValue(VETERAN_AGES, rng));

  rng.shuffle(young);
  rng.shuffle(emerging);
  rng.shuffle(prime);
  rng.shuffle(experienced);
  rng.shuffle(veteran);

  const remaining = [
    ...emerging.slice(4),
    ...experienced.slice(3),
    ...young,
    ...veteran,
  ];
  rng.shuffle(remaining);

  const starterAges = [
    ...prime.slice(0, 6),
    ...emerging.slice(0, 2),
    ...experienced.slice(0, 2),
    ...remaining.slice(0, 1),
  ];
  const rotationAges = [
    ...prime.slice(6, 9),
    ...emerging.slice(2, 4),
    ...experienced.slice(2, 3),
    ...remaining.slice(1, 2),
  ];
  const backupAges = remaining.slice(2, 9);

  rng.shuffle(starterAges);
  rng.shuffle(rotationAges);
  rng.shuffle(backupAges);

  return {
    starter: starterAges,
    rotation: rotationAges,
    backup: backupAges,
  };
}

function targetBest11Overall(clubReputation: number): number {
  return 45 + 0.38 * clubReputation;
}

function pickPlayerNation(
  homeNation: Nation,
  otherNations: readonly Nation[],
  homeShare: number,
  rng: Rng,
): Nation {
  if (otherNations.length === 0 || rng.chance(homeShare)) {
    return homeNation;
  }
  return rng.weighted(otherNations, (n) => Math.max(10, n.reputation));
}

function pickContractYears(age: number, rng: Rng): number {
  if (rng.chance(0.15)) return 1;
  if (age >= 34) return 2;
  if (age >= 32) return rng.chance(0.6) ? 2 : 3;
  return pickWeightedValue(CONTRACT_LONG_YEARS, rng);
}

interface SquadDraft {
  id: Id;
  position: Position;
  tier: SquadTier;
  age: number;
  nation: Nation;
  curve: Curve;
  offset: number;
}

/** Generates the 25-player first-team squad, contracts, and market values; returns weekly squad wages. */
function generateClubSquad(
  state: GameState,
  club: Club,
  homeNation: Nation,
  otherNations: readonly Nation[],
  startSeason: number,
  rng: Rng,
): number {
  const agePools = sampleSquadAges(rng);
  const ageCursor: Record<SquadTier, number> = { starter: 0, rotation: 0, backup: 0 };

  const drafts: SquadDraft[] = [];
  for (const slot of SQUAD_TEMPLATE) {
    const id = nextId(state, 'p');
    const position: Position =
      slot.position === 'WIDE_MID' ? (rng.chance(0.5) ? 'LM' : 'RM') : slot.position;
    const pool = agePools[slot.tier];
    const ageIdx = ageCursor[slot.tier];
    ageCursor[slot.tier] = ageIdx + 1;
    const age = pool[ageIdx] ?? 26;
    const nation = pickPlayerNation(homeNation, otherNations, HOME_NATIONAL_SHARE, rng);
    const curve = curveOf(id);

    let offset: number;
    if (slot.tier === 'starter') {
      offset = rng.normal(1.5, 2.2);
    } else if (slot.tier === 'rotation') {
      offset = age < 24 ? rng.normal(-1.5, 3.5) : rng.normal(-5.0, 2.0);
    } else {
      offset = age < 24 ? rng.normal(-2.5, 4) : rng.normal(-9.5, 2.0);
    }

    drafts.push({ id, position, tier: slot.tier, age, nation, curve, offset });
  }

  // Calibrate basePeak so the best 11 average overall matches 45 + 0.38 * club.reputation.
  const target = targetBest11Overall(club.reputation);
  let basePeak = target;
  for (let iter = 0; iter < 4; iter++) {
    const abilities = drafts.map((d) => {
      const peak = clamp(basePeak + d.offset, 25, 97);
      return clamp(ageAbility(peak, d.age, d.position, d.curve), 20, 99);
    });
    abilities.sort((a, b) => b - a);
    const top11 = abilities.slice(0, 11);
    const top11Mean = top11.reduce((sum, v) => sum + v, 0) / Math.max(1, top11.length);
    const delta = target - top11Mean;
    if (Math.abs(delta) < 0.05) break;
    basePeak += delta;
  }

  const created: { player: Player; ovr: number; age: number }[] = [];
  for (const d of drafts) {
    const peak = clamp(basePeak + d.offset, 25, 97);
    const rawAbility = ageAbility(peak, d.age, d.position, d.curve);
    const ability = clampInt(rawAbility, 20, 99);
    let potential: number;
    if (hasNotPeaked(peak, d.age, d.position, d.curve)) {
      const sd = d.age <= 20 ? 4 : 2.5;
      // Young squad players were selected for their promise, so it sits above their level.
      potential = clampInt(peak + headroom(d.age, d.position, d.curve) + rng.normal(d.age <= 23 ? 2 : 1, sd), ability, 94);
    } else {
      potential = ability;
    }

    const spec: PlayerSpec = {
      id: d.id,
      nationId: d.nation.id,
      style: resolveNameStyle(d.nation.namePool),
      birthDate: randomBirthDate(startSeason, d.age, rng),
      date: state.date,
      position: d.position,
      ability,
      potential,
    };
    const player = createPlayer(spec, rng);
    state.players[player.id] = player;
    club.squadIds.push(player.id);
    created.push({ player, ovr: overall(player), age: d.age });
  }

  created.sort((a, b) => {
    if (b.ovr !== a.ovr) return b.ovr - a.ovr;
    if (b.player.potential !== a.player.potential) return b.player.potential - a.player.potential;
    return a.player.id < b.player.id ? -1 : a.player.id > b.player.id ? 1 : 0;
  });

  const top11Items = created.slice(0, 11);
  const actualBest11Mean =
    top11Items.reduce((sum, item) => sum + item.ovr, 0) / Math.max(1, top11Items.length);
  const prospectThreshold = Math.round(actualBest11Mean) - 2;

  let totalWages = 0;
  for (let i = 0; i < created.length; i++) {
    const item = created[i];
    if (item === undefined) continue;
    const rank = i + 1;

    let role: SquadRole;
    if (rank <= 3) {
      role = 'star';
    } else if (rank <= 11) {
      role = 'important';
    } else if (item.age < 20 && item.player.potential >= prospectThreshold) {
      role = 'prospect';
    } else if (rank <= 18) {
      role = 'rotation';
    } else {
      role = 'backup';
    }

    const baseWage = fairWage(item.ovr, club.reputation);
    const wage = Math.max(250, Math.round(baseWage * rng.float(0.85, 1.15)));
    const years = pickContractYears(item.age, rng);
    const startDate = fromYMD(startSeason - rng.int(0, 2), 7, 1);
    const endDate = seasonEnd(startSeason + years - 1);

    const contract: Contract = {
      clubId: club.id,
      wage,
      startDate,
      endDate,
      role,
    };
    item.player.contract = contract;
    item.player.value = marketValue(item.player, state.date);
    totalWages += wage;
  }

  return totalWages;
}

/** Creates one academy player (youth: true, role: prospect) and adds him to the club. */
export function createAcademyPlayer(state: GameState, club: Club, age: number, rng: Rng, wanted?: Position, bonus = 0): Player {
  const homeNation = state.nations[club.nationId];
  if (homeNation === undefined) throw new Error(`Unknown nation ${club.nationId}`);
  const otherNations = Object.values(state.nations).filter((n) => n.id !== club.nationId);
  const position = wanted ?? pickWeightedValue(FREE_AGENT_POSITIONS, rng);
  const id = nextId(state, 'p');
  const nation = pickPlayerNation(homeNation, otherNations, 0.9, rng);
  const youthBonus = (club.facilities.youth - 10) * 0.4 + (homeNation.youthRating - 13) * 0.3;
  const peak = clamp(targetBest11Overall(club.reputation) - 7.5 + youthBonus + bonus + rng.normal(0, 5), 45, 94);
  const ability = clampInt(ageAbility(peak, age, position, curveOf(id)), 30, 75);
  const season = seasonOf(state.date);
  const player = createPlayer({
    id,
    nationId: nation.id,
    style: resolveNameStyle(nation.namePool),
    birthDate: randomBirthDate(season, age, rng),
    date: state.date,
    position,
    ability,
    potential: clampInt(peak + headroom(age, position, curveOf(id)) + rng.normal(0, 3), ability, 94),
  }, rng);
  player.youth = true;
  player.contract = {
    clubId: club.id,
    wage: Math.max(250, Math.round(fairWage(overall(player), club.reputation) * rng.float(0.85, 1.15))),
    startDate: fromYMD(season, 7, 1),
    endDate: seasonEnd(season + rng.int(1, 3) - 1),
    role: 'prospect',
  };
  player.value = marketValue(player, state.date);
  state.players[id] = player;
  club.youthIds.push(id);
  return player;
}

/** Fills a new club's academy with 8 players aged 15 to 18. */
function generateClubYouth(state: GameState, club: Club, rng: Rng): void {
  const positions: readonly Position[] = [
    'GK',
    'CB',
    rng.pick(['LB', 'CB']),
    rng.pick(['RB', 'CB']),
    rng.pick(['DM', 'CM']),
    rng.pick(['CM', 'AM']),
    rng.pick(['LW', 'RW', 'LM', 'RM']),
    'ST',
  ];
  for (const position of positions) createAcademyPlayer(state, club, rng.int(15, 18), rng, position, 2.5);
}
/** Builds strictly decreasing integer league prizes averaging 15% of division revenue. */
function makeLeaguePrizeMoney(clubCount: number, avgRevenue: number): number[] {
  if (clubCount <= 0) return [];
  const step = avgRevenue >= 10_000_000 ? 10_000 : avgRevenue >= 1_000_000 ? 1_000 : 100;
  const avgPrize = avgRevenue * 0.15;
  const prizes: number[] = [];

  for (let i = 0; i < clubCount; i++) {
    const weight = clubCount === 1 ? 1 : 1.8 - (1.6 * i) / (clubCount - 1);
    let amount = Math.max(step, Math.round((avgPrize * weight) / step) * step);
    const prev = prizes[i - 1];
    if (prev !== undefined && amount >= prev) {
      amount = Math.max(1, prev - Math.min(step, Math.max(1, prev - 1)));
    }
    prizes.push(amount);
  }
  return prizes;
}

/** Builds increasing integer cup prizes by round scaled to the nation's top-tier revenue. */
function makeCupPrizeMoney(rounds: number, topDivAvgRevenue: number): number[] {
  if (rounds <= 0) return [];
  const finalPrize = Math.max(50_000, roundMoney(topDivAvgRevenue * 0.04));
  const prizes: number[] = [];
  for (let r = 0; r < rounds; r++) {
    const scale = 0.5 ** (rounds - 1 - r);
    const raw = Math.max(5_000, roundMoney(finalPrize * scale));
    const prev = prizes[r - 1];
    prizes.push(prev !== undefined ? Math.max(prev, raw) : raw);
  }
  return prizes;
}

/** Computes club finances consistent with expected season revenue = squadWages * 52 / 0.6. */
function computeClubFinances(
  squadWages: number,
  capacity: number,
  homeGames: number,
  rng: Rng,
): ClubFinances {
  const expectedRevenue = Math.round((squadWages * 52) / 0.6);
  const expectedHomeCrowd = Math.max(1, homeGames * capacity * HOME_ATTENDANCE_RATE);
  const ticketPrice = Math.max(5, Math.round((expectedRevenue * 0.25) / expectedHomeCrowd));
  const sponsorPerSeason = roundMoney(expectedRevenue * rng.float(0.18, 0.22));
  const wageBudget = Math.round(squadWages * 1.1);
  const transferBudget = roundMoney(expectedRevenue * rng.float(0.13, 0.19));
  const balance = roundMoney(expectedRevenue * rng.float(0.23, 0.27));

  return {
    balance,
    transferBudget,
    wageBudget,
    ticketPrice,
    sponsorPerSeason,
    ledger: [],
  };
}

/** Generates 150 uncontracted free agents (overall 45..68) distributed across all nations. */
function generateFreeAgents(
  state: GameState,
  nations: readonly Nation[],
  startSeason: number,
  rng: Rng,
): void {
  if (nations.length === 0) return;

  for (let i = 0; i < FREE_AGENT_COUNT; i++) {
    const nation = nations[i % nations.length];
    if (nation === undefined) continue;
    const id = nextId(state, 'p');
    const position = pickWeightedValue(FREE_AGENT_POSITIONS, rng);
    const age = rng.normalInt(27, 4.2, 19, 35);
    const ability = rng.normalInt(57, 6.5, 45, 68);
    const curve = curveOf(id);

    const currentAtRef = ageAbility(ability, age, position, curve);
    let maxFutureAtRef = currentAtRef;
    for (let futureAge = age + 1; futureAge <= 35; futureAge++) {
      const val = ageAbility(ability, futureAge, position, curve);
      if (val > maxFutureAtRef) maxFutureAtRef = val;
    }

    const potential =
      maxFutureAtRef > currentAtRef + 0.05
        ? clampInt(ability + (maxFutureAtRef - currentAtRef) + headroom(age, position, curve) + rng.normal(0, 3), ability, 82)
        : ability;

    const spec: PlayerSpec = {
      id,
      nationId: nation.id,
      style: resolveNameStyle(nation.namePool),
      birthDate: randomBirthDate(startSeason, age, rng),
      date: state.date,
      position,
      ability,
      potential,
    };
    const player = createPlayer(spec, rng);
    player.value = 0;
    state.players[player.id] = player;
  }
}

function generateWorld(config: WorldConfig): GameState {
  if (config.nations.length === 0) {
    throw new RangeError('WorldConfig must define at least one nation');
  }

  const rng = new Rng(config.seed);
  const nationsRng = rng.fork('nations');
  const leaguesRng = rng.fork('leagues');
  const clubsRng = rng.fork('clubs');
  const freeAgentsRng = rng.fork('freeAgents');

  const date = seasonStart(config.startSeason);
  const state: GameState = {
    schemaVersion: SCHEMA_VERSION,
    seed: config.seed,
    rngState: rng.state,
    idCounter: 0,
    date,
    seasonId: config.startSeason,
    settings: {
      lang: config.lang,
      difficulty: 'normal',
      pace: 'standard',
      matchView: 'keyMoments',
      autoSave: true,
    },
    manager: {
      name: config.managerName,
      nationId: '',
      reputation: 30,
      boardConfidence: 60,
      objectives: [],
      history: [],
    },
    nations: {},
    clubs: {},
    players: {},
    competitions: {},
    fixtures: {},
    transfers: {
      window: 'summer',
      offers: [],
      shortlist: [],
      history: [],
    },
    inbox: [],
    calendar: [],
    history: [],
    recentReports: {},
  };

  // 1. Nations
  const nationList: Nation[] = [];
  const nationConfigs = new Map<Id, NationConfig>();
  for (const nc of config.nations) {
    const id = nextId(state, 'n');
    const nation: Nation = {
      id,
      name: nc.name,
      ...(nc.code ? { code: nc.code } : {}),
      namePool: nc.namePool,
      reputation: clampInt(nc.reputation, 1, 100),
      youthRating: clampInt(nc.youthRating, 1, 20),
      youthIntakeDay: nationsRng.int(245, 285),
    };
    state.nations[id] = nation;
    nationList.push(nation);
    nationConfigs.set(id, nc);
  }

  const mainNation = nationList[0];
  if (mainNation === undefined) {
    throw new RangeError('WorldConfig must define at least one nation');
  }
  state.manager.nationId = mainNation.id;

  // 2. Leagues, clubs, squads, youth, staff, finances, and domestic cups
  const usedTowns = new Set<string>();
  const usedAbbrs = new Set<string>();

  for (const nation of nationList) {
    const nc = nationConfigs.get(nation.id);
    if (nc === undefined || nc.divisions <= 0 || nc.clubsPerDivision <= 0) continue;
    const sizeOf = (tier: number): number => Math.max(2, nc.divisionSizes?.[tier - 1] ?? nc.clubsPerDivision);

    const style = resolveNameStyle(nation.namePool);
    const otherNations = nationList.filter((n) => n.id !== nation.id);
    const allNationIds = nationList.map((n) => n.id);
    const nationLeagueIds: Id[] = [];
    const nationClubIds: Id[] = [];
    let topDivAvgRevenue = 10_000_000;

    for (let tier = 1; tier <= nc.divisions; tier++) {
      const leagueId = nextId(state, 'k');
      nationLeagueIds.push(leagueId);
      const { name, shortName } = makeLeagueNames(nation, tier);
      const rules: LeagueRules = {
        kind: 'league',
        meetings: nc.meetings ?? 2,
        pointsWin: 3,
        pointsDraw: 1,
        tiebreakers: ['gd', 'gf', 'h2h', 'wins'],
        prizeMoneyByPosition: [],
        tvMoneyPerClub: 0,
        squadLimit: SQUAD_LIMIT,
      };
      const league: Competition = {
        id: leagueId,
        name,
        shortName,
        type: 'league',
        nationId: nation.id,
        tier,
        reputation: clampInt(nation.reputation - (tier - 1) * 18, 1, 100),
        seasonId: config.startSeason,
        clubIds: [],
        rules,
        fixtureIds: [],
      };
      state.competitions[leagueId] = league;
    }

    // Wire promotion and relegation between adjacent tiers.
    const moveCount = nc.moves ?? Math.min(3, Math.max(1, Math.floor(nc.clubsPerDivision / 4)));
    for (let idx = 0; idx < nationLeagueIds.length; idx++) {
      const leagueId = nationLeagueIds[idx];
      if (leagueId === undefined) continue;
      const comp = state.competitions[leagueId];
      if (comp === undefined || comp.rules.kind !== 'league') continue;

      const upperId = nationLeagueIds[idx - 1];
      if (upperId !== undefined) {
        comp.rules.promotion = { toCompetitionId: upperId, count: moveCount };
      }
      const lowerId = nationLeagueIds[idx + 1];
      if (lowerId !== undefined) {
        comp.rules.relegation = { toCompetitionId: lowerId, count: moveCount };
      }
    }

    // Generate clubs per division and calibrate division-level and club-level finances together.
    for (let idx = 0; idx < nationLeagueIds.length; idx++) {
      const leagueId = nationLeagueIds[idx];
      if (leagueId === undefined) continue;
      const league = state.competitions[leagueId];
      if (league === undefined || league.rules.kind !== 'league') continue;

      const tier = idx + 1;
      const leagueRng = leaguesRng.fork(`league:${leagueId}`);
      const size = sizeOf(tier);
      const clubReps = divisionReputations(nation.reputation, tier, size, leagueRng);
      const homeGames = Math.max(1, Math.round(((size - 1) * (nc.meetings ?? 2)) / 2));
      const divClubs: { club: Club; squadWages: number; finRng: Rng }[] = [];

      for (let slot = 0; slot < size; slot++) {
        const clubId = nextId(state, 'c');
        const clubRng = clubsRng.fork(`club:${clubId}`);
        const identityRng = clubRng.fork('identity');
        const staffRng = clubRng.fork('staff');
        const squadRng = clubRng.fork('squad');
        const youthRng = clubRng.fork('youth');
        const finRng = clubRng.fork('finances');

        const reputation = clubReps[slot] ?? clampInt(nation.reputation, 20, 95);
        const city = townName(style, identityRng, usedTowns);
        const { name, shortName } = clubName(style, city, identityRng);
        const abbr = clubAbbr(name, usedAbbrs);
        const colors = pickKitColors(identityRng);
        const badge: BadgeSpec = {
          shape: identityRng.pick(BADGE_SHAPES),
          pattern: identityRng.pick(BADGE_PATTERNS),
          symbol: identityRng.pick(BADGE_SYMBOLS),
        };
        const capacity = stadiumCapacity(reputation, identityRng);
        const stadiumName = makeStadiumName(style, city, identityRng);
        const facilityBase = 2 + (reputation / 100) * 17;
        const training = clampInt(facilityBase + identityRng.normal(0, 1.5), 1, 20);
        const youth = clampInt(
          facilityBase + (nation.youthRating - 13) * 0.25 + identityRng.normal(0, 1.5),
          1,
          20,
        );
        const foundedMean = 1965 - ((reputation - 30) / 70) * 55;
        const founded = identityRng.normalInt(foundedMean, 14, 1890, 1990);
        const coach = personName(style, clubRng.fork('manager'));

        const club: Club = {
          id: clubId,
          name,
          shortName,
          abbr,
          nationId: nation.id,
          city,
          founded,
          colors,
          badge,
          managerName: `${coach.firstName} ${coach.lastName}`,
          reputation,
          stadium: { name: stadiumName, capacity },
          facilities: { training, youth },
          finances: {
            balance: 0,
            transferBudget: 0,
            wageBudget: 0,
            ticketPrice: 10,
            sponsorPerSeason: 0,
            ledger: [],
          },
          squadIds: [],
          youthIds: [],
          staff: makeStaff(state, reputation, nation.id, style, allNationIds, staffRng),
          leagueId,
          tactics: makeTactics(identityRng),
          aiProfile: makeAiProfile(reputation, youth, identityRng),
          history: [],
        };

        const squadWages = generateClubSquad(
          state,
          club,
          nation,
          otherNations,
          config.startSeason,
          squadRng,
        );
        generateClubYouth(state, club, youthRng);

        state.clubs[clubId] = club;
        league.clubIds.push(clubId);
        nationClubIds.push(clubId);
        divClubs.push({ club, squadWages, finRng });
      }

      let revenueSum = 0;
      for (const entry of divClubs) {
        entry.club.finances = computeClubFinances(
          entry.squadWages,
          entry.club.stadium.capacity,
          homeGames,
          entry.finRng,
        );
        revenueSum += Math.round((entry.squadWages * 52) / 0.6);
      }

      const avgRevenue = Math.round(revenueSum / Math.max(1, divClubs.length));
      if (tier === 1) topDivAvgRevenue = avgRevenue;
      league.rules.tvMoneyPerClub = roundMoney(avgRevenue * 0.3);
      league.rules.prizeMoneyByPosition = makeLeaguePrizeMoney(divClubs.length, avgRevenue);
      // A squad of stars attracts sponsors: no club starts with wages above 90 % of its income.
      const prizes = league.rules.prizeMoneyByPosition;
      const shared = league.rules.tvMoneyPerClub + prizes.reduce((a, b) => a + b, 0) / prizes.length;
      for (const { club, squadWages } of divClubs) {
        const gate = homeGames * club.stadium.capacity * HOME_ATTENDANCE_RATE * club.finances.ticketPrice;
        const needed = roundMoney((squadWages * 52) / 0.9 - shared - gate);
        club.finances.sponsorPerSeason = Math.max(club.finances.sponsorPerSeason, needed);
      }
    }

    // Domestic cup for all clubs of the nation.
    if (nc.domesticCup && nationClubIds.length >= 2) {
      const cupId = nextId(state, 'k');
      const rounds = roundCount(nationClubIds.length);
      const cupRules: CupRules = {
        kind: 'cup',
        legs: 1,
        extraTime: true,
        penalties: true,
        roundKeys: [],
        prizeMoneyByRound: makeCupPrizeMoney(rounds, topDivAvgRevenue),
      };
      const cup: Competition = {
        id: cupId,
        name: CUP_NAMES[style].replace('{n}', nation.name),
        shortName: `${nationCode(nation.name)} K`,
        type: 'cup',
        nationId: nation.id,
        reputation: clampInt(nation.reputation - 5, 1, 100),
        seasonId: config.startSeason,
        clubIds: [...nationClubIds],
        rules: cupRules,
        fixtureIds: [],
      };
      state.competitions[cupId] = cup;
    }
  }

  // 3. Free agents
  generateFreeAgents(state, nationList, config.startSeason, freeAgentsRng);

  // 4. First season schedule & calendar
  setupSeason(state, config.startSeason, rng.fork('season'));
  state.rngState = rng.state;
  return state;
}

/** Procedural WorldGenerator implementation. */
export const worldGenerator: WorldGenerator = {
  generate: generateWorld,
};

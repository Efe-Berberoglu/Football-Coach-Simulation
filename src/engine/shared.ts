/** What the quick and the detailed engine have in common: weights, injuries, shootouts, ratings, reasons. */

import type { Rng } from '../core/rng';
import type {
  ExplanationItem, Id, Injury, Player, Position, Side, TeamMatchStats, TeamSheet,
} from '../core/types';
import { abilityFactor } from './abilities';

export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Chance of scoring in a penalty shootout. */
const SHOOTOUT_GOAL = 0.76;

/** Relative weight of skills for picking a player: 1 at 65, about double at 85. */
export const skill = (...values: number[]) => Math.exp(0.035 * (values.reduce((s, v) => s + v, 0) / values.length - 65));

export interface Outcome {
  goals: number;
  red: number;
}

/** Energy a player loses per full match, before his own pressing and tempo. */
export function energyDrain(p: Player, position: Position, press: number): number {
  return (40 - 0.2 * p.attributes.stamina) * abilityFactor(p, 'drain') * press * (position === 'GK' ? 0.35 : 1);
}

/** Extra running through pressing and tempo. */
export const pressLoad = (t: { pressing: number; tempo: number }) => 1 + 0.05 * (t.pressing - 3) + 0.03 * (t.tempo - 3);

/** Match rating 3..10: result, clean sheet, the player's own events (`points`) and some noise. */
export function matchRating(
  o: { position: Position; played: number; margin: number; conceded: number; points: number; noise: number },
): number {
  const weight = Math.min(1, o.played / 60);
  const defensive = o.position === 'GK' || o.position === 'CB' || o.position === 'LB' || o.position === 'RB';
  let r = 6.5 + 0.22 * clamp(o.margin, -3, 3) * weight + o.noise * (0.4 + 0.6 * weight) + o.points;
  if (defensive && o.played >= 60) r += o.conceded === 0 ? 0.45 : -0.12 * Math.max(0, o.conceded - 1);
  return Math.round(clamp(r, 3, 10) * 10) / 10;
}

export function bestRated(ratings: Record<Id, number>): Id | undefined {
  let best: Id | undefined;
  for (const [id, r] of Object.entries(ratings)) if (!best || r > (ratings[best] ?? 0)) best = id;
  return best;
}

export const SCORER: Readonly<Record<Position, number>> = {
  GK: 0, CB: 0.1, LB: 0.07, RB: 0.07, LWB: 0.1, RWB: 0.1, DM: 0.12, CM: 0.25, AM: 0.55,
  LM: 0.35, RM: 0.35, LW: 0.62, RW: 0.62, ST: 1,
};
export const ASSIST: Readonly<Record<Position, number>> = {
  GK: 0.02, CB: 0.1, LB: 0.45, RB: 0.45, LWB: 0.55, RWB: 0.55, DM: 0.3, CM: 0.6, AM: 1,
  LM: 0.8, RM: 0.8, LW: 0.95, RW: 0.95, ST: 0.5,
};
export const BOOKING: Readonly<Record<Position, number>> = {
  GK: 0.2, CB: 1.1, LB: 1, RB: 1, LWB: 1, RWB: 1, DM: 1.4, CM: 1.1, AM: 0.8,
  LM: 0.8, RM: 0.8, LW: 0.65, RW: 0.65, ST: 0.75,
};
/** Share of goals per 15-minute block. */
export const GOAL_BLOCKS = [13.7, 15.1, 16.2, 17.7, 17.2, 20.2] as const;

/** [i18n key, weight, shortest absence, longest absence] in days. */
export const INJURIES = [
  ['injury.knock', 30, 2, 7], ['injury.calf', 12, 5, 20], ['injury.hamstring', 16, 8, 35],
  ['injury.groin', 9, 6, 25], ['injury.thigh', 10, 5, 20], ['injury.ankle', 11, 5, 40],
  ['injury.back', 5, 3, 14], ['injury.shoulder', 3, 10, 45], ['injury.foot', 3, 20, 70],
  ['injury.concussion', 2, 7, 12], ['injury.knee', 4, 20, 90], ['injury.acl', 0.8, 180, 270],
] as const;

export function rollInjury(ctx: { date: number }, rng: Rng): Injury {
  const [type, , lo, hi] = rng.weighted(INJURIES, (i) => i[1]);
  // Skewed toward the short end of the range.
  const days = Math.round(lo + (hi - lo) * rng.next() ** 2);
  return {
    type, startDate: ctx.date, returnDate: ctx.date + days,
    severity: days < 14 ? 'minor' : days < 60 ? 'moderate' : 'major',
  };
}

export function emptyStats(): TeamMatchStats {
  return { possession: 50, shots: 0, shotsOnTarget: 0, xg: 0, corners: 0, fouls: 0, yellow: 0, red: 0, offsides: 0, passes: 0, passAccuracy: 0 };
}

/** The chosen taker if he is on the pitch, otherwise the best one. */
export function penaltyTaker<T extends { player: Player }>(
  team: { sheet: TeamSheet; pitch: ReadonlyMap<Id, T> },
): T | undefined {
  const chosen = team.sheet.lineup.tactics.setPieceTakers?.penalty;
  const named = chosen ? team.pitch.get(chosen) : undefined;
  if (named) return named;
  const score = (o: T) => o.player.attributes.penalties * 2 + o.player.attributes.composure;
  return [...team.pitch.values()].reduce<T | undefined>((best, o) => (!best || score(o) > score(best) ? o : best), undefined);
}

export function takePenalties(rng: Rng): { home: number; away: number } {
  let h = 0, a = 0;
  for (let i = 0; i < 5; i++) {
    const left = 5 - i;
    if (h > a + left || a > h + left) break;
    if (rng.chance(SHOOTOUT_GOAL)) h++;
    if (h > a + left || a > h + left - 1) break;
    if (rng.chance(SHOOTOUT_GOAL)) a++;
  }
  while (h === a) {
    const scoredH = rng.chance(SHOOTOUT_GOAL);
    const scoredA = rng.chance(SHOOTOUT_GOAL);
    if (scoredH) h++;
    if (scoredA) a++;
  }
  return { home: h, away: a };
}

/** Reasons for the result, most important first. `extra` holds what only the detailed engine knows. */
export function explain(
  home: Outcome, away: Outcome, stats: Record<Side, TeamMatchStats>, extra: ExplanationItem[] = [],
): ExplanationItem[] {
  const items = [...extra];
  const add = (factor: ExplanationItem['factor'], gap: number, scale: number, params: Record<string, string | number>) => {
    const weight = clamp(Math.abs(gap) / scale, 0, 1);
    if (weight >= 0.15) items.push({ factor, side: gap > 0 ? 'home' : 'away', weight, text: { key: `why.${factor}`, params } });
  };
  add('chanceQuality', stats.home.xg - stats.away.xg, 2, { home: stats.home.xg, away: stats.away.xg });
  add('midfieldControl', stats.home.possession - stats.away.possession, 40, { home: stats.home.possession, away: stats.away.possession });
  add('discipline', away.red - home.red, 1.5, { home: home.red, away: away.red });
  const luck = home.goals - stats.home.xg - (away.goals - stats.away.xg);
  add('luck', luck, 3, { home: home.goals, away: away.goals });
  return items.sort((a, b) => b.weight - a.weight);
}

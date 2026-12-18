/**
 * Match-day strength: what a line-up is worth once condition, roles, shape and
 * tactics are counted. Effect sizes respect the caps in docs/CALIBRATION.md.
 */

import type { MatchContext, Player, Position, Tactics, TeamSheet } from '../core/types';
import { FORMATIONS } from './formations';
import { familiarityFactor, rawOverall } from './ratings';
import { resolveRole } from './roles';

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export interface ConditionFactors {
  form: number;
  morale: number;
  energy: number;
  sharpness: number;
}

/** Each factor as a share, e.g. -0.06 = 6 % weaker. Also feeds the player page's bars. */
export function conditionFactors(player: Player): ConditionFactors {
  const c = player.condition;
  return {
    form: c.form > 0 ? clamp((c.form - 6.6) / 2.4, -1, 1) * 0.025 : 0,
    morale: clamp((c.morale - 50) / 50, -1, 1) * 0.04,
    // 60 % energy costs about 15 % of the physical attributes, so about 6 % overall.
    energy: -clamp(100 - c.fitness, 0, 100) * 0.0015,
    sharpness: c.sharpness < 60 ? -((60 - c.sharpness) / 60) * 0.08 : 0,
  };
}

/** Rating at a position on the day, unrounded. */
export function effectiveRating(player: Player, position: Position): number {
  return effectiveRatingWith(player, position, conditionMultiplier(player));
}

/** The day's condition as one multiplier, for callers that rate a player at many positions. */
export function conditionMultiplier(player: Player): number {
  const f = conditionFactors(player);
  return 1 + f.form + f.morale + f.energy + f.sharpness;
}

/** effectiveRating() with the condition multiplier already worked out. */
export function effectiveRatingWith(player: Player, position: Position, multiplier: number): number {
  return rawOverall(player.attributes, position) * familiarityFactor(player.positions[position]) * multiplier;
}

/** How much each position adds to attack, midfield and defence. */
const SHARE: Readonly<Record<Position, readonly [number, number, number]>> = {
  GK: [0, 0.05, 1.3],
  CB: [0.05, 0.15, 1],
  LB: [0.2, 0.25, 0.8], RB: [0.2, 0.25, 0.8],
  LWB: [0.35, 0.35, 0.65], RWB: [0.35, 0.35, 0.65],
  DM: [0.12, 0.9, 0.7],
  CM: [0.35, 1, 0.35],
  AM: [0.8, 0.8, 0.1],
  LM: [0.55, 0.5, 0.3], RM: [0.55, 0.5, 0.3],
  LW: [0.8, 0.35, 0.12], RW: [0.8, 0.35, 0.12],
  ST: [1, 0.15, 0.05],
};

/** Total shares of a 4-4-2, the reference shape for "enough players in this area". */
const REFERENCE = FORMATIONS['4-4-2'].reduce<[number, number, number]>(
  (sum, s) => {
    const w = SHARE[s.position];
    return [sum[0] + w[0], sum[1] + w[1], sum[2] + w[2]];
  },
  [0, 0, 0],
);

export interface TeamStrength {
  /** Rating-scale values (about 40..90). */
  attack: number;
  midfield: number;
  defence: number;
  /** Averages that decide how well a tactic fits the squad. */
  stamina: number;
  attackPace: number;
  defencePace: number;
}

export function teamStrength(sheet: TeamSheet): TeamStrength {
  const { lineup, players } = sheet;
  const roles = lineup.tactics.roles ?? {};
  const value = [0, 0, 0];
  const share = [0, 0, 0];
  let stamina = 0, attackPace = 0, attackPaceW = 0, defencePace = 0, defencePaceW = 0, count = 0;

  for (const { slot, position, playerId } of lineup.slots) {
    const p = players[playerId];
    if (!p) continue;
    const rating = effectiveRating(p, position);
    const { effect } = resolveRole(roles[slot], position);
    const bonus = [effect.attack, effect.control, effect.defence + effect.cover];
    const w = SHARE[position];
    for (let i = 0; i < 3; i++) {
      value[i]! += rating * w[i]! * (1 + bonus[i]!);
      share[i]! += w[i]!;
    }
    const pace = (p.attributes.pace + p.attributes.acceleration) / 2;
    attackPace += pace * w[0];
    attackPaceW += w[0];
    if (position !== 'GK') {
      defencePace += pace * w[2];
      defencePaceW += w[2];
      stamina += p.attributes.stamina;
      count++;
    }
  }
  // Quality is the weighted mean; having more or fewer players in an area shifts it a little.
  const line = (i: 0 | 1 | 2) =>
    share[i]! > 0 ? (value[i]! / share[i]!) * (share[i]! / REFERENCE[i]) ** 0.12 : 1;
  return {
    attack: line(0),
    midfield: line(1),
    defence: line(2),
    stamina: stamina / Math.max(1, count),
    attackPace: attackPace / Math.max(0.01, attackPaceW),
    defencePace: defencePace / Math.max(0.01, defencePaceW),
  };
}

/**
 * Log-scale change to the chances a tactic creates and allows. Every slider gives and
 * takes; only the fit with the squads makes a choice good. Each is capped at ±12 %.
 */
export function tacticEffect(
  t: Tactics, own: TeamStrength, opp: TeamStrength,
): { created: number; allowed: number } {
  const mentality = t.mentality - 3;
  const pressing = t.pressing - 3;
  const tempo = t.tempo - 3;
  const line = t.defensiveLine - 3;
  const pressFit = clamp((own.stamina - 65) / 15, -1, 1);
  const directFit = clamp((own.attackPace - opp.defencePace) / 15, -1, 1);
  const widthFit = clamp((own.attack - own.midfield) / 10, -1, 1);
  const lineRisk = clamp((opp.attackPace - own.defencePace) / 15, -1, 1);

  const created =
    0.035 * mentality + 0.012 * pressing * (1 + pressFit) + 0.015 * tempo +
    0.012 * line + 0.015 * (t.directness - 3) * directFit + 0.012 * (t.width - 3) * widthFit;
  const allowed =
    0.035 * mentality + 0.012 * pressing * (1 - pressFit) + 0.015 * tempo +
    0.012 * line + 0.025 * line * lineRisk - (t.timeWasting ? 0.03 : 0);
  return {
    created: clamp(created - (t.timeWasting ? 0.04 : 0), -0.12, 0.12),
    allowed: clamp(allowed, -0.12, 0.12),
  };
}

/** How much weaker the best outfield substitutes are than the starters they can replace. */
export function benchGap(sheet: TeamSheet): number {
  const bench = sheet.lineup.bench.map((id) => sheet.players[id]).filter((p): p is Player => p !== undefined && p.primaryPosition !== 'GK');
  let sum = 0, count = 0;
  for (const { position, playerId } of sheet.lineup.slots) {
    const starter = sheet.players[playerId];
    if (!starter || position === 'GK') continue;
    let best = 0;
    for (const p of bench) best = Math.max(best, effectiveRating(p, position));
    sum += Math.max(0, effectiveRating(starter, position) - best);
    count++;
  }
  return count > 0 ? sum / count : 0;
}

/** Tuned in tests/calibration/quick.test.ts. */
export const GOAL_MODEL = {
  /**
   * Level of scoring. Higher than the 1.35 goals a team averages, because in generated
   * squads attack ratings sit about 3 points below defence ratings.
   */
  base: Math.log(1.44),
  /** Half of the home/away log gap. */
  home: 0.125,
  attackVsDefence: 0.046,
  midfield: 0.021,
  /** Goals scored and conceded, in log terms, per point of bench gap beyond the usual 7. Quick sim only. */
  bench: { created: -0.016, allowed: 0.007 },
  /** Dixon-Coles low-score correction. */
  rho: -0.07,
} as const;

export interface GoalExpectation {
  home: number;
  away: number;
  homeStrength: TeamStrength;
  awayStrength: TeamStrength;
}

/** Expected goals of both sides over 90 minutes. */
export function goalExpectation(ctx: MatchContext): GoalExpectation {
  const h = teamStrength(ctx.home);
  const a = teamStrength(ctx.away);
  const ht = tacticEffect(ctx.home.lineup.tactics, h, a);
  const at = tacticEffect(ctx.away.lineup.tactics, a, h);
  const m = GOAL_MODEL;
  const venue = ctx.neutralVenue ? 0 : m.home;
  const mid = m.midfield * (h.midfield - a.midfield);
  const home = m.base + venue + m.attackVsDefence * (h.attack - a.defence) + mid + ht.created + at.allowed;
  const away = m.base - venue + m.attackVsDefence * (a.attack - h.defence) - mid + at.created + ht.allowed;
  return {
    home: clamp(Math.exp(home), 0.15, 5.5),
    away: clamp(Math.exp(away), 0.15, 5.5),
    homeStrength: h,
    awayStrength: a,
  };
}

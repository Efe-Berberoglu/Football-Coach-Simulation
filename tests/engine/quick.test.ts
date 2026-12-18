import { describe, expect, it } from 'vitest';
import { Rng } from '../../src/core/rng';
import type { MatchReport } from '../../src/core/types';
import { isAvailable, pickLineup } from '../../src/engine/lineup';
import { quickSim } from '../../src/engine/quick';
import { conditionFactors, goalExpectation, tacticEffect, teamStrength } from '../../src/engine/strength';
import { TACTICS, context, makePlayer, makeTeam } from '../helpers/squad';

const rng = new Rng('squads');
const home = makeTeam('h', 70, rng);
const away = makeTeam('a', 70, rng);
const many = (n: number, extra = {}): MatchReport[] =>
  Array.from({ length: n }, (_, i) => quickSim.simulate(context(home, away, extra), new Rng(`m${i}`)));

describe('pickLineup', () => {
  it('fills 11 distinct slots with one keeper in goal and the bench apart', () => {
    const { slots, bench } = home.lineup;
    const ids = slots.map((s) => s.playerId);
    expect(new Set([...ids, ...bench]).size).toBe(11 + bench.length);
    expect(bench).toHaveLength(9);
    for (const s of slots) expect(home.players[s.playerId]!.primaryPosition === 'GK').toBe(s.position === 'GK');
  });

  it('never benches a clearly better player, and rests exhausted ones', () => {
    const squad = Object.values(makeTeam('x', 65, new Rng(4)).players);
    const star = makePlayer('star', 'ST', 90, new Rng(5));
    const starts = () => pickLineup([...squad, star], TACTICS).slots.some((s) => s.playerId === 'star');
    expect(starts()).toBe(true);
    star.condition.fitness = 25;
    expect(starts()).toBe(false);
  });

  it('knows who is available', () => {
    const p = makePlayer('p', 'CM', 70, new Rng(1));
    expect(isAvailable(p, 100)).toBe(true);
    p.condition.injury = { type: 'injury.knock', startDate: 95, returnDate: 101, severity: 'minor' };
    expect(isAvailable(p, 100)).toBe(false);
    expect(isAvailable(p, 101)).toBe(true);
    p.condition.suspendedMatches = 1;
    expect(isAvailable(p, 101)).toBe(false);
  });
});

describe('strength', () => {
  it('keeps condition effects within the caps', () => {
    const p = makePlayer('p', 'CM', 70, new Rng(1));
    p.condition = { ...p.condition, form: 10, morale: 100, fitness: 60, sharpness: 0 };
    const best = conditionFactors(p);
    p.condition = { ...p.condition, form: 1, morale: 0 };
    const worst = conditionFactors(p);
    expect([best.form, worst.form, best.morale, worst.morale]).toEqual([0.025, -0.025, 0.04, -0.04]);
    expect(best.energy).toBeCloseTo(-0.06);
    expect(best.sharpness).toBeCloseTo(-0.08);
  });

  it('caps every tactic at 12 % per side', () => {
    const s = teamStrength(home);
    for (const v of [1, 5]) {
      const all = { ...TACTICS, mentality: v, pressing: v, tempo: v, width: v, directness: v, defensiveLine: v };
      const { created, allowed } = tacticEffect(all, s, { ...s, attackPace: 95 });
      expect(Math.abs(created)).toBeLessThanOrEqual(0.12);
      expect(Math.abs(allowed)).toBeLessThanOrEqual(0.12);
    }
  });

  it('makes a high line riskier against fast attackers', () => {
    const s = teamStrength(home);
    const high = { ...TACTICS, defensiveLine: 5 };
    expect(tacticEffect(high, s, { ...s, attackPace: s.defencePace + 15 }).allowed)
      .toBeGreaterThan(tacticEffect(high, s, { ...s, attackPace: s.defencePace - 15 }).allowed);
  });

  it('favours the home side, except at a neutral venue', () => {
    const normal = goalExpectation(context(home, home));
    const neutral = goalExpectation(context(home, home, { neutralVenue: true }));
    expect(normal.home - normal.away).toBeGreaterThan(0.2);
    expect(normal.home - normal.away).toBeLessThan(0.4);
    expect(neutral.home).toBeCloseTo(neutral.away, 10);
  });
});

describe('quickSim', () => {
  it('is deterministic and leaves its input untouched', () => {
    const ctx = context(home, away);
    const before = JSON.stringify(ctx);
    expect(quickSim.simulate(ctx, new Rng(5))).toEqual(quickSim.simulate(ctx, new Rng(5)));
    expect(JSON.stringify(ctx)).toBe(before);
  });

  it('produces consistent reports', () => {
    for (const r of many(1500)) {
      const { summary: s } = r;
      for (const side of ['home', 'away'] as const) {
        const sheet = side === 'home' ? home : away;
        const scored = s.goals.filter((g) => g.team === side);
        expect(scored.length).toBe(side === 'home' ? s.homeGoals : s.awayGoals);
        expect(s.stats[side].shotsOnTarget).toBeGreaterThanOrEqual(scored.filter((g) => !g.ownGoal).length);
        expect(s.stats[side].shots).toBeGreaterThanOrEqual(s.stats[side].shotsOnTarget);
        const played = Object.entries(r.minutes).filter(([id]) => sheet.players[id]);
        // 11 players for 90 minutes, less when someone was sent off or went off injured.
        expect(played.reduce((sum, [, m]) => sum + m, 0)).toBeLessThanOrEqual(990 + 5);
        expect(played.length).toBeLessThanOrEqual(16);
        for (const g of scored) {
          const own = g.ownGoal ? (side === 'home' ? away : home) : sheet;
          expect(own.players[g.scorerId]).toBeDefined();
          expect(r.minutes[g.scorerId]).toBeGreaterThan(0);
          expect(g.assistId).not.toBe(g.scorerId);
        }
      }
      expect(s.stats.home.possession + s.stats.away.possession).toBe(100);
      expect(r.events.map((e) => e.minute)).toEqual(r.events.map((e) => e.minute).sort((a, b) => a - b));
      for (const id of Object.keys(r.minutes)) {
        expect(r.ratings[id]).toBeGreaterThanOrEqual(3);
        expect(r.ratings[id]).toBeLessThanOrEqual(10);
        expect(r.fitnessAfter[id]).toBeLessThanOrEqual(100);
      }
    }
  });

  it('always finds a winner in a knockout, also over two legs', () => {
    const knockout = { extraTime: true, penalties: true };
    let shootouts = 0;
    for (const r of many(1500, { knockout })) {
      const { homeGoals, awayGoals, shootout, aet } = r.summary;
      if (homeGoals === awayGoals) {
        expect(aet).toBe(true);
        expect(shootout!.home).not.toBe(shootout!.away);
        shootouts++;
      } else expect(shootout).toBeUndefined();
    }
    expect(shootouts).toBeGreaterThan(100);
    for (const r of many(300, { knockout: { ...knockout, aggregate: [0, 1] } })) {
      const { homeGoals, awayGoals, shootout } = r.summary;
      expect(shootout !== undefined).toBe(homeGoals === awayGoals + 1);
    }
  });
});

describe('explanation', () => {
  it('always credits the side that its own numbers favour, strongest first', () => {
    for (const { explanation } of many(200)) {
      for (const { factor, side, text } of explanation) {
        if (factor !== 'chanceQuality' && factor !== 'midfieldControl') continue;
        expect(Number(text.params!['home']) > Number(text.params!['away']) ? 'home' : 'away', factor).toBe(side);
      }
      const weights = explanation.map((e) => e.weight);
      expect(weights).toEqual([...weights].sort((a, b) => b - a));
    }
  });
});

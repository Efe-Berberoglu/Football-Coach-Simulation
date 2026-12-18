/// <reference types="node" />
/** The detailed engine against real football and against the quick sim (docs/CALIBRATION.md). */
import { describe, expect, it } from 'vitest';
import { Rng } from '../../src/core/rng';
import type { Tactics } from '../../src/core/types';
import { matchEngine } from '../../src/engine/detailed';
import { quickSim } from '../../src/engine/quick';
import { TARGETS, measure } from '../helpers/measure';
import type { Simulate } from '../helpers/measure';
import { context, generatedDivision, makeTeam } from '../helpers/squad';

const SEASONS = Number(process.env['SEASONS'] ?? 60); // 60 = 22,800 matches
const WORLDS = [1, 2, 3, 4, 5, 6].map(generatedDivision);

describe('detailed engine calibration', () => {
  const detailed = measure(matchEngine.simulate, WORLDS, SEASONS);
  const quick = measure(quickSim.simulate, WORLDS, SEASONS);
  const { values, blockShares } = detailed;
  const show = (v: typeof values) => Object.entries(v).map(([k, x]) => `${k}=${x.toFixed(3)}`).join('  ');
  console.log(`detailed ${show(values)}\nquick    ${show(quick.values)}\nblocks ${blockShares.map((b) => b.toFixed(1)).join(' ')}`);

  for (const [key, [lo, hi]] of Object.entries(TARGETS)) {
    it(`${key} is within ${lo}..${hi}`, () => {
      const v = values[key as keyof typeof values];
      expect(v).toBeGreaterThanOrEqual(lo);
      expect(v).toBeLessThanOrEqual(hi);
    });
  }

  it('spreads goals over the match like real football', () => {
    const want = [13.7, 15.1, 16.2, 17.7, 17.2, 20.2];
    blockShares.forEach((share, i) => expect(Math.abs(share - want[i]!)).toBeLessThan(2));
  });

  it('takes less than 50 ms per match', () => expect(values.msPerMatch).toBeLessThan(50));

  it('agrees with the quick sim on goals, results and scores', () => {
    expect(Math.abs(values.goals - quick.values.goals)).toBeLessThan(0.03);
    for (const k of ['home', 'draw', 'away'] as const) expect(Math.abs(values[k] - quick.values[k]), k).toBeLessThan(1.5);
    const divergence = detailed.grid.reduce((sum, count, i) => {
      const p = count / detailed.n;
      const q = Math.max(0.5, quick.grid[i]!) / quick.n;
      return sum + (p > 0 ? p * Math.log(p / q) : 0);
    }, 0);
    console.log(`score grid divergence ${divergence.toFixed(5)}`);
    expect(divergence).toBeLessThan(0.01);
  });

  it('gives every team the same points per game as the quick sim', () => {
    // Six teams from the top to the bottom of one division, 15,000 matches each.
    const teams = [0, 4, 8, 12, 16, 19].map((i) => WORLDS[0]![i]!);
    const table = (simulate: Simulate) => {
      const points = teams.map(() => 0);
      const reps = 1500;
      teams.forEach((h, i) => teams.forEach((a, j) => {
        if (i === j) return;
        const ctx = context(h, a);
        for (let k = 0; k < reps; k++) {
          const { homeGoals, awayGoals } = simulate(ctx, new Rng(`${i}:${j}:${k}`)).summary;
          points[i]! += homeGoals > awayGoals ? 3 : homeGoals === awayGoals ? 1 : 0;
          points[j]! += awayGoals > homeGoals ? 3 : homeGoals === awayGoals ? 1 : 0;
        }
      }));
      return points.map((p) => p / (reps * 10));
    };
    const d = table(matchEngine.simulate);
    const q = table(quickSim.simulate);
    console.log(`points per game: detailed ${d.map((v) => v.toFixed(2)).join(' ')} | quick ${q.map((v) => v.toFixed(2)).join(' ')}`);
    d.forEach((v, i) => expect(Math.abs(v - q[i]!), `team ${i}`).toBeLessThan(0.05));
  }, 300_000);

  it('gives no tactic more than 0.10 points per game over the default', () => {
    const opponent = makeTeam('o', 70, new Rng('opponent'));
    const ppg = (change: Partial<Tactics>) => {
      const ctx = context(makeTeam('t', 70, new Rng('same squad'), change), opponent, { neutralVenue: true });
      let points = 0;
      const n = 8000;
      for (let i = 0; i < n; i++) {
        const { homeGoals, awayGoals } = matchEngine.simulate(ctx, new Rng(`t${i}`)).summary;
        points += homeGoals > awayGoals ? 3 : homeGoals === awayGoals ? 1 : 0;
      }
      return points / n;
    };
    const base = ppg({});
    for (const key of ['mentality', 'pressing', 'tempo', 'width', 'directness', 'defensiveLine'] as const) {
      for (const v of [1, 5]) expect(ppg({ [key]: v }) - base, `${key}=${v}`).toBeLessThan(0.1);
    }
  }, 300_000);
});

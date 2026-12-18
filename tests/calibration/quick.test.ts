/** Quick-sim against the real-football targets in docs/CALIBRATION.md. Run: npm run calibrate */
import { describe, expect, it } from 'vitest';
import { Rng } from '../../src/core/rng';
import { quickSim } from '../../src/engine/quick';
import { goalExpectation } from '../../src/engine/strength';
import { TARGETS, measure } from '../helpers/measure';
import { context, generatedDivision, makeTeam } from '../helpers/squad';

const SEASONS = 60; // 22,800 matches
const WORLDS = [1, 2, 3, 4, 5, 6].map(generatedDivision);

describe('quick-sim calibration', () => {
  const { values, blockShares } = measure(quickSim.simulate, WORLDS, SEASONS);
  console.log(Object.entries(values).map(([k, v]) => `${k}=${v.toFixed(3)}`).join('  '));

  for (const [key, [lo, hi]] of Object.entries(TARGETS)) {
    it(`${key} is within ${lo}..${hi}`, () => {
      const v = values[key as keyof typeof values];
      expect(v).toBeGreaterThanOrEqual(lo);
      expect(v).toBeLessThanOrEqual(hi);
    });
  }

  // Budget from docs/ARCHITECTURE.md.
  it('takes less than 0.3 ms per fixture', () => expect(values.msPerMatch).toBeLessThan(0.3));

  it('spreads goals over the match like real football', () => {
    const want = [13.7, 15.1, 16.2, 17.7, 17.2, 20.2];
    blockShares.forEach((share, i) => expect(Math.abs(share - want[i]!)).toBeLessThan(2));
  });

  it('lets a weak side upset a strong one at a realistic rate', () => {
    // The pairing whose expected goals are closest to 2.2 vs 0.8 at a neutral venue.
    const pairs = WORLDS.flatMap((teams) => teams.flatMap((a) => teams.filter((b) => b !== a).map((b) => {
      const e = goalExpectation(context(a, b, { neutralVenue: true }));
      return { a, b, e, gap: Math.hypot(e.home - 2.2, e.away - 0.8) };
    })));
    const { a: strong, b: weak, e: xg, gap } = pairs.reduce((x, y) => (y.gap < x.gap ? y : x));
    expect(gap).toBeLessThan(0.08);
    console.log(`upset xG: ${xg.home.toFixed(2)} vs ${xg.away.toFixed(2)}`);
    let lost = 0, drawn = 0;
    const n = 20_000;
    for (let i = 0; i < n; i++) {
      const { homeGoals, awayGoals } = quickSim.simulate(context(strong, weak, { neutralVenue: true }), new Rng(`u${i}`)).summary;
      if (homeGoals < awayGoals) lost++; else if (homeGoals === awayGoals) drawn++;
    }
    console.log(`upset: lost=${((100 * lost) / n).toFixed(1)} drawn=${((100 * drawn) / n).toFixed(1)}`);
    expect(Math.abs((100 * lost) / n - 11)).toBeLessThan(3);
    expect(Math.abs((100 * drawn) / n - 20)).toBeLessThan(3);
  });

  it('gives no tactic more than 0.10 points per game over the default', () => {
    const r = new Rng('tactics');
    const opponent = makeTeam('o', 70, r);
    const ppg = (tactics: object) => {
      const team = makeTeam('t', 70, new Rng('same squad'), tactics);
      let pts = 0;
      const n = 20_000;
      for (let i = 0; i < n; i++) {
        const { homeGoals, awayGoals } = quickSim.simulate(context(team, opponent, { neutralVenue: true }), new Rng(`t${i}`)).summary;
        pts += homeGoals > awayGoals ? 3 : homeGoals === awayGoals ? 1 : 0;
      }
      return pts / n;
    };
    const base = ppg({});
    for (const key of ['mentality', 'pressing', 'tempo', 'width', 'directness', 'defensiveLine']) {
      for (const v of [1, 5]) expect(ppg({ [key]: v }) - base, `${key}=${v}`).toBeLessThan(0.1);
    }
  }, 120_000);
});

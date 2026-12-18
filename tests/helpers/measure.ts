/** Plays seasons with one engine and collects every number in docs/CALIBRATION.md. */
import { roundRobin } from '../../src/career/fixtures';
import { Rng } from '../../src/core/rng';
import type { MatchContext, MatchReport, TeamSheet } from '../../src/core/types';
import { context } from './squad';

export type Simulate = (ctx: MatchContext, rng: Rng) => MatchReport;

export function measure(simulate: Simulate, worlds: TeamSheet[][], seasons: number) {
  const c = {
    n: 0, goals: 0, h: 0, d: 0, a: 0, s00: 0, s11: 0, s10: 0, shots: 0, onTarget: 0, xgOpen: 0, pens: 0, yellow: 0,
    red: 0, corners: 0, injuries: 0, subs: 0, champion: 0, bottom: 0, topScorer: 0, assists: 0, seconds: 0, ms: 0,
  };
  const blocks = [0, 0, 0, 0, 0, 0];
  /** Matches per score; 5 stands for five or more. */
  const grid = Array.from({ length: 36 }, () => 0);

  for (let season = 0; season < seasons; season++) {
    const teams = worlds[season % worlds.length]!;
    const points = new Map(teams.map((t) => [t.clubId, 0]));
    const scorers = new Map<string, number>();
    for (const [i, p] of roundRobin(teams.map((t) => t.clubId), 2, new Rng(season)).entries()) {
      const home = teams.find((t) => t.clubId === p.homeId)!;
      const away = teams.find((t) => t.clubId === p.awayId)!;
      const ctx = context(home, away);
      const start = performance.now();
      const r = simulate(ctx, new Rng(`${season}:${i}`));
      c.ms += performance.now() - start;
      const { homeGoals: hg, awayGoals: ag, stats, goals } = r.summary;
      c.n++;
      c.goals += hg + ag;
      grid[Math.min(5, hg) * 6 + Math.min(5, ag)]!++;
      if (hg > ag) c.h++; else if (hg < ag) c.a++; else c.d++;
      if (hg + ag === 0) c.s00++;
      if (hg === 1 && ag === 1) c.s11++;
      if (hg + ag === 1) c.s10++;
      points.set(p.homeId, points.get(p.homeId)! + (hg > ag ? 3 : hg === ag ? 1 : 0));
      points.set(p.awayId, points.get(p.awayId)! + (ag > hg ? 3 : hg === ag ? 1 : 0));
      const missed = r.events.filter((e) => e.type === 'penaltyMiss').length;
      const pens = missed + goals.filter((g) => g.penalty).length;
      c.pens += pens;
      for (const s of [stats.home, stats.away]) {
        c.shots += s.shots; c.onTarget += s.shotsOnTarget; c.xgOpen += s.xg;
        c.yellow += s.yellow; c.red += s.red; c.corners += s.corners;
      }
      c.xgOpen -= 0.78 * pens;
      c.injuries += r.injuries.length;
      c.subs += r.events.filter((e) => e.type === 'sub').length;
      for (const g of goals) {
        blocks[Math.min(5, Math.floor((g.minute - 1) / 15))]!++;
        if (!g.ownGoal) scorers.set(g.scorerId, (scorers.get(g.scorerId) ?? 0) + 1);
      }
    }
    const sorted = [...points.values()].sort((x, y) => y - x);
    c.champion += sorted[0]! / seasons;
    c.bottom += sorted.at(-1)! / seasons;
    c.topScorer += Math.max(...scorers.values()) / seasons;
  }

  const per = (v: number) => v / c.n;
  const pct = (v: number) => (100 * v) / c.n;
  const values = {
    goals: per(c.goals), home: pct(c.h), draw: pct(c.d), away: pct(c.a), '0-0': pct(c.s00), '1-1': pct(c.s11),
    '1-0/0-1': pct(c.s10), shots: per(c.shots) / 2, onTarget: per(c.onTarget) / 2, conversion: (100 * c.goals) / c.shots,
    xgPerShot: c.xgOpen / (c.shots - c.pens), pens: per(c.pens), yellow: per(c.yellow), red: per(c.red),
    corners: per(c.corners), injuries: per(c.injuries) / 2, subs: per(c.subs) / 2, champion: c.champion,
    bottom: c.bottom, topScorer: c.topScorer, msPerMatch: per(c.ms),
  };
  return { values, blockShares: blocks.map((b) => (100 * b) / c.goals), grid, n: c.n };
}

/** Accepted band per metric. */
export const TARGETS: Record<string, [number, number]> = {
  goals: [2.65, 2.85], home: [42.5, 47.5], draw: [23.5, 28.5], away: [26.5, 31.5], '0-0': [6, 8], '1-1': [11, 13],
  '1-0/0-1': [15, 18], shots: [11.5, 13.5], onTarget: [3.9, 4.7], conversion: [9.5, 12.5], xgPerShot: [0.095, 0.115],
  pens: [0.25, 0.3], yellow: [4, 4.8], red: [0.1, 0.2], corners: [9, 11], injuries: [0.35, 0.55], subs: [3.5, 4.5],
  champion: [84, 95], bottom: [20, 30], topScorer: [18, 32],
};

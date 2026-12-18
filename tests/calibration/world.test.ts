/** Quick-sim on generated squads: the synthetic calibration must also hold in real worlds. */
import { describe, expect, it } from 'vitest';
import { Rng } from '../../src/core/rng';
import type { TeamSheet } from '../../src/core/types';
import { pickLineup } from '../../src/engine/lineup';
import { quickSim } from '../../src/engine/quick';
import { defaultWorldConfig, worldGenerator } from '../../src/world/generate';
import { context } from '../helpers/squad';

const SEASONS = 8;

describe('generated leagues', () => {
  const rows = [1, 2, 3].flatMap((seed) => {
    const state = worldGenerator.generate(defaultWorldConfig({ seed, lang: 'en', managerName: 'T' }));
    return Object.values(state.competitions).filter((c) => c.type === 'league').map((league) => {
      const sheets = new Map<string, TeamSheet>(league.clubIds.map((id) => {
        const club = state.clubs[id]!;
        const players = club.squadIds.map((p) => state.players[p]!);
        return [id, { clubId: id, morale: 60, lineup: pickLineup(players, club.tactics), players: Object.fromEntries(players.map((p) => [p.id, p])) }];
      }));
      let goals = 0, n = 0, home = 0, draws = 0, champion = 0, bottom = 0;
      for (let s = 0; s < SEASONS; s++) {
        const pts = new Map(league.clubIds.map((id) => [id, 0]));
        for (const id of league.fixtureIds) {
          const f = state.fixtures[id]!;
          const r = quickSim.simulate(context(sheets.get(f.homeId)!, sheets.get(f.awayId)!), new Rng(`${seed}:${s}:${id}`)).summary;
          goals += r.homeGoals + r.awayGoals;
          n++;
          if (r.homeGoals > r.awayGoals) { home++; pts.set(f.homeId, pts.get(f.homeId)! + 3); }
          else if (r.homeGoals < r.awayGoals) pts.set(f.awayId, pts.get(f.awayId)! + 3);
          else { draws++; for (const c of [f.homeId, f.awayId]) pts.set(c, pts.get(c)! + 1); }
        }
        const sorted = [...pts.values()].sort((a, b) => b - a);
        const meetings = league.rules.kind === 'league' ? league.rules.meetings : 2;
        const perGame = 38 / ((league.clubIds.length - 1) * meetings); // compare every league on 38 games
        champion += (sorted[0]! * perGame) / SEASONS;
        bottom += (sorted.at(-1)! * perGame) / SEASONS;
      }
      return { league: `${seed} ${league.shortName}`, tier: league.tier, goals: goals / n, home: home / n, draw: draws / n, champion, bottom };
    });
  });
  console.log(rows.map((r) => `${r.league}: goals ${r.goals.toFixed(2)} home ${r.home.toFixed(2)} draw ${r.draw.toFixed(2)} champion ${r.champion.toFixed(0)} bottom ${r.bottom.toFixed(0)}`).join('\n'));
  const mean = (key: 'goals' | 'home' | 'draw' | 'champion' | 'bottom', list = rows) => list.reduce((s, r) => s + r[key], 0) / list.length;

  it('keeps goals and results realistic in every league', () => {
    for (const r of rows) {
      expect(r.goals, r.league).toBeGreaterThan(2.5);
      expect(r.goals, r.league).toBeLessThan(3.1);
    }
    expect(mean('goals')).toBeGreaterThan(2.65);
    expect(mean('goals')).toBeLessThan(2.9);
    expect(mean('home')).toBeGreaterThan(0.42);
    expect(mean('home')).toBeLessThan(0.48);
    expect(mean('draw')).toBeGreaterThan(0.23);
    expect(mean('draw')).toBeLessThan(0.285);
  });

  it('gives top divisions a believable table', () => {
    const top = rows.filter((r) => r.tier === 1);
    expect(mean('champion', top)).toBeGreaterThan(78);
    expect(mean('champion', top)).toBeLessThan(95);
    expect(mean('bottom', top)).toBeGreaterThan(18);
    expect(mean('bottom', top)).toBeLessThan(32);
  });
});

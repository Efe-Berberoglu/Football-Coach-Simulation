import { describe, expect, it } from 'vitest';
import { startCareer } from '../../src/career/commands';
import { tacticWarnings } from '../../src/career/tactics';
import type { GameState, Lineup } from '../../src/core/types';
import { defaultWorldConfig, worldGenerator } from '../../src/world/generate';

const state: GameState = worldGenerator.generate(defaultWorldConfig({ seed: 5, lang: 'tr', managerName: 'T' }));
startCareer(state, Object.values(state.competitions)[0]!.clubIds[4]!);
const base = (): Lineup => structuredClone(state.manager.lineup!);
const keys = (l: Lineup) => tacticWarnings(state, l).map((w) => w.key);
const xiPlayers = (l: Lineup) => l.slots.map((s) => state.players[s.playerId]!);

describe('tactic warnings', () => {
  it('stays quiet at neutral settings with a fit, normal side', () => {
    const l = base();
    Object.assign(l.tactics, { mentality: 3, pressing: 3, tempo: 3, width: 3, directness: 3, defensiveLine: 3 });
    for (const p of xiPlayers(l)) p.condition.fitness = 100;
    expect(keys(l)).toEqual([]);
  });

  it('warns about a high line with slow centre-backs, and not with quick ones', () => {
    const l = base();
    l.tactics.defensiveLine = 5;
    const cbs = l.slots.filter((s) => s.position === 'CB').map((s) => state.players[s.playerId]!);
    for (const p of cbs) { p.attributes.pace = 50; p.attributes.acceleration = 50; }
    expect(keys(l)).toContain('slowHighLine');
    for (const p of cbs) { p.attributes.pace = 80; p.attributes.acceleration = 80; }
    expect(keys(l)).not.toContain('slowHighLine');
  });

  it('warns about pressing with tired or low-stamina players', () => {
    const l = base();
    l.tactics.pressing = 5;
    const out = xiPlayers(l).filter((_, i) => l.slots[i]!.position !== 'GK');
    for (const p of out) { p.attributes.stamina = 50; p.condition.fitness = 60; }
    expect(keys(l)).toEqual(expect.arrayContaining(['pressTired', 'pressUnfit']));
  });

  it('warns about a stretched side and about takers or a captain left out', () => {
    const l = base();
    l.tactics.mentality = 5;
    l.tactics.defensiveLine = 1;
    l.tactics.setPieceTakers = { penalty: l.bench[0]! };
    l.tactics.captainId = l.bench[1]!;
    expect(keys(l)).toEqual(expect.arrayContaining(['stretched', 'takerBenched', 'captainBenched']));
    l.tactics.setPieceTakers = { penalty: l.slots[10]!.playerId };
    l.tactics.captainId = l.slots[9]!.playerId;
    expect(keys(l)).not.toContain('takerBenched');
    expect(keys(l)).not.toContain('captainBenched');
  });
});
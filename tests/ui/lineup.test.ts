import { describe, expect, it } from 'vitest';
import type { Lineup } from '../../src/core/types';
import { FORMATIONS } from '../../src/engine/formations';
import { swapPlayers } from '../../src/ui/screens/Lineup';

const lineup: Lineup = {
  formation: '4-4-2',
  slots: FORMATIONS['4-4-2'].map((s, i) => ({ slot: s.slot, position: s.position, playerId: `s${i}` })),
  bench: ['b0', 'b1', 'b2'],
  tactics: { formation: '4-4-2', mentality: 3, pressing: 3, tempo: 3, width: 3, directness: 3, defensiveLine: 3 },
};
const ids = (l: Lineup | null) => l!.slots.map((s) => s.playerId);

describe('swapPlayers', () => {
  it('swaps two starters and leaves the slots in place', () => {
    const next = swapPlayers(lineup, 's1', 's4');
    expect(ids(next)[1]).toBe('s4');
    expect(ids(next)[4]).toBe('s1');
    expect(next!.slots.map((s) => s.slot)).toEqual(lineup.slots.map((s) => s.slot));
    expect(next!.bench).toEqual(lineup.bench);
  });

  it('exchanges starter and bench, in either order', () => {
    for (const next of [swapPlayers(lineup, 's3', 'b1'), swapPlayers(lineup, 'b1', 's3')]) {
      expect(ids(next)[3]).toBe('b1');
      expect(next!.bench).toEqual(['b0', 's3', 'b2']);
    }
  });

  it('lets a reserve replace a starter or a bench player', () => {
    const start = swapPlayers(lineup, 's3', 'r');
    expect(ids(start)[3]).toBe('r');
    expect(start!.bench).toEqual(lineup.bench);
    const bench = swapPlayers(lineup, 'r', 'b0');
    expect(ids(bench)).toEqual(ids(lineup));
    expect(bench!.bench).toEqual(['r', 'b1', 'b2']);
  });

  it('returns null when nothing changes, and never changes its input', () => {
    const before = JSON.stringify(lineup);
    expect(swapPlayers(lineup, 's1', 's1')).toBeNull();
    expect(swapPlayers(lineup, 'r1', 'r2')).toBeNull();
    swapPlayers(lineup, 's1', 'b1');
    expect(JSON.stringify(lineup)).toBe(before);
  });
});

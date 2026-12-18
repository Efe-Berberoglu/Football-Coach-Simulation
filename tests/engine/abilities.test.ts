import { describe, expect, it } from 'vitest';
import type { GameState } from '../../src/core/types';
import { ABILITY_IDS, abilitiesOf, abilityFactor } from '../../src/engine/abilities';
import { overall } from '../../src/engine/ratings';
import { energyDrain } from '../../src/engine/shared';
import en from '../../src/ui/i18n/en.json';
import { defaultWorldConfig, worldGenerator } from '../../src/world/generate';

const state: GameState = worldGenerator.generate(defaultWorldConfig({ seed: 3, lang: 'en', managerName: 'A' }));
const players = Object.values(state.players);

describe('special abilities', () => {
  it('are rare, found mostly among good players, and all of them exist in a new world', () => {
    const withAny = (list: typeof players) => list.filter((p) => abilitiesOf(p).length > 0).length / list.length;
    expect(withAny(players)).toBeLessThan(0.2);
    expect(withAny(players.filter((p) => overall(p) >= 80))).toBeGreaterThan(0.5);
    const seen = new Set(players.flatMap(abilitiesOf));
    expect([...seen].sort()).toEqual([...ABILITY_IDS].sort());
  });

  it('follow from the attributes and change only their own effect', () => {
    const p = structuredClone(players.find((x) => x.primaryPosition === 'ST' && abilitiesOf(x).length === 0)!);
    expect(abilityFactor(p, 'score')).toBe(1);
    Object.assign(p.attributes, { finishing: 85, composure: 85 });
    expect(abilitiesOf(p)).toEqual(['coolFinisher']);
    expect(abilityFactor(p, 'score')).toBeCloseTo(1.15);
    expect(abilityFactor(p, 'create')).toBe(1);
  });

  it('a tireless player loses less energy', () => {
    const p = structuredClone(players[0]!);
    p.attributes.stamina = 85;
    const before = energyDrain(p, 'CM', 1);
    p.attributes.stamina = 86;
    expect(energyDrain(p, 'CM', 1)).toBeLessThan(before * 0.92);
  });

  it('all have a name and an explanation', () => {
    for (const id of ABILITY_IDS) for (const key of [`ability.${id}`, `ability.${id}.hint`]) expect(Object.keys(en)).toContain(key);
  });
});

import { describe, expect, it } from 'vitest';
import type { AttributeKey, Attributes, Player, Position } from '../../src/core/types';
import { FORMATIONS, FORMATION_IDS } from '../../src/engine/formations';
import { ALL_POSITIONS, POSITION_WEIGHTS, bestPositions, headline, overall } from '../../src/engine/ratings';
import { ROLES, defaultRole, resolveRole, rolesFor } from '../../src/engine/roles';

const KEYS = (
  'finishing longShots passing vision crossing dribbling firstTouch heading tackling marking setPieces ' +
  'composure reactions interceptions offTheBall aggression shotPower volleys penalties longPassing curve balance slidingTackle ' +
  'pace acceleration stamina strength agility jumping ' +
  'gkReflexes gkHandling gkPositioning gkDiving gkKicking'
).split(' ') as AttributeKey[];

function player(primary: Position, base: number, over: Partial<Attributes> = {}): Player {
  const attributes = Object.fromEntries(KEYS.map((k) => [k, over[k] ?? base])) as unknown as Attributes;
  // Only the fields the ratings module reads.
  return { primaryPosition: primary, positions: { [primary]: 20 }, attributes } as unknown as Player;
}
const gkSkills = (v: number): Partial<Attributes> => ({
  gkReflexes: v, gkHandling: v, gkPositioning: v, gkDiving: v, gkKicking: v,
});

describe('ratings', () => {
  it('gives the attribute level itself when all attributes are equal', () => {
    for (const pos of ALL_POSITIONS) expect(overall(player(pos, 70))).toBe(70);
  });

  it('rates a goalkeeper low as a striker, and a striker low in goal', () => {
    const gk = player('GK', 30, { ...gkSkills(80), reactions: 70, composure: 70 });
    const st = player('ST', 75, gkSkills(10));
    expect(overall(gk)).toBeGreaterThan(68);
    expect(overall(gk, 'ST')).toBeLessThan(35);
    expect(overall(st, 'GK')).toBeLessThan(30);
    expect(bestPositions(gk, 1)).toEqual(['GK']);
  });

  it('lowers the overall at unfamiliar positions', () => {
    const p = player('CM', 70);
    p.positions.DM = 15;
    expect(overall(p, 'DM')).toBeLessThan(overall(p, 'CM'));
    expect(overall(p, 'ST')).toBe(56);
    expect(bestPositions(p, 2)).toEqual(['CM', 'DM']);
  });

  it('never drops when an attribute improves', () => {
    for (const pos of ALL_POSITIONS) {
      for (const key of Object.keys(POSITION_WEIGHTS[pos]) as AttributeKey[]) {
        expect(overall(player(pos, 60, { [key]: 99 }))).toBeGreaterThanOrEqual(60);
      }
    }
  });
});

describe('headline scores', () => {
  it('sums up an outfield player and a goalkeeper in six scores each', () => {
    const field = headline(player('CM', 70, gkSkills(10)).attributes, false);
    expect(field.map((h) => h.key)).toEqual(['pace', 'shooting', 'passing', 'dribbling', 'defending', 'physical']);
    expect(field.every((h) => h.value === 70)).toBe(true);
    const keeper = headline(player('GK', 40, gkSkills(80)).attributes, true);
    expect(keeper.map((h) => h.value)).toEqual([80, 80, 80, 80, 40, 80]);
  });

  it('moves only the score an attribute belongs to', () => {
    const before = headline(player('ST', 60).attributes, false);
    const after = headline(player('ST', 60, { finishing: 90 }).attributes, false);
    expect(after.filter((h, i) => h.value !== before[i]!.value).map((h) => h.key)).toEqual(['shooting']);
  });
});

describe('formations', () => {
  it('has 12 formations of 11 unique slots with exactly one goalkeeper', () => {
    expect(FORMATION_IDS).toHaveLength(12);
    for (const id of FORMATION_IDS) {
      const slots = FORMATIONS[id];
      expect(new Set(slots.map((s) => s.slot)).size).toBe(11);
      expect(new Set(slots.map((s) => `${s.x}:${s.y}`)).size).toBe(11);
      expect(slots.filter((s) => s.position === 'GK')).toHaveLength(1);
    }
  });

  it('matches the number of defenders in its name and is symmetric', () => {
    for (const id of FORMATION_IDS) {
      const slots = FORMATIONS[id];
      const backs = slots.filter((s) => ['CB', 'LB', 'RB'].includes(s.position)).length;
      const wingBacks = slots.filter((s) => ['LWB', 'RWB'].includes(s.position)).length;
      expect(id.startsWith('5') ? backs + wingBacks : backs).toBe(Number(id[0]));
      expect(slots.reduce((sum, s) => sum + s.y - 50, 0)).toBe(0);
    }
  });
});

describe('roles', () => {
  it('only offers trade-offs: the effects of every role add up to zero', () => {
    for (const r of ROLES) {
      const { attack, control, defence, cover } = r.effect;
      expect(attack + control + defence + cover).toBeCloseTo(0, 10);
      for (const v of [attack, control, defence, cover]) expect(Math.abs(v)).toBeLessThanOrEqual(0.07);
    }
  });

  it('offers a choice at every position and falls back for an invalid role', () => {
    for (const pos of ALL_POSITIONS) {
      expect(rolesFor(pos).length).toBeGreaterThanOrEqual(2);
      expect(defaultRole(pos).positions).toContain(pos);
    }
    expect(resolveRole('targetForward', 'GK').id).toBe('goalkeeper');
    expect(resolveRole('playmaker', 'AM').id).toBe('playmaker');
  });
});

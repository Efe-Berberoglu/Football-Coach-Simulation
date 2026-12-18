import { describe, expect, it } from 'vitest';
import { fromYMD } from '../../src/core/calendar';
import { Rng } from '../../src/core/rng';
import type { Position } from '../../src/core/types';
import { ALL_POSITIONS, bestPositions, overall } from '../../src/engine/ratings';
import { ageAbility, createPlayer, curveOf, type Curve } from '../../src/world/players';

const date = fromYMD(2026, 7, 1);
const make = (position: Position, ability: number, i: number, age = 24) =>
  createPlayer({
    id: `p_${i}`, nationId: 'n_1', style: 'turkish', birthDate: date - Math.round(age * 365.25) - 10, date, position,
    ability, potential: ability + 5,
  }, new Rng(`${position}${ability}${i}${age}`));

describe('createPlayer', () => {
  it('hits the requested overall exactly, with valid attributes', () => {
    for (const pos of ALL_POSITIONS) {
      for (const ability of [30, 45, 58.6, 70, 82, 92]) {
        for (let i = 0; i < 8; i++) {
          const p = make(pos, ability, i, 17 + i * 2.5);
          expect(overall(p), `${pos} ${ability}`).toBe(Math.round(ability));
          for (const v of Object.values(p.attributes)) {
            expect(Number.isInteger(v)).toBe(true);
            expect(v).toBeGreaterThanOrEqual(1);
            expect(v).toBeLessThanOrEqual(99);
          }
          expect(p.positions[pos]).toBe(20);
          expect(p.primaryPosition).toBe(pos);
          expect(p.potential).toBeGreaterThanOrEqual(overall(p));
          expect(p.contract).toBeUndefined();
        }
      }
    }
  });

  it('makes players best at their own position or a close relative', () => {
    let own = 0;
    for (const pos of ALL_POSITIONS) {
      for (let i = 0; i < 20; i++) if (bestPositions(make(pos, 70, i), 3).includes(pos)) own++;
    }
    expect(own / (ALL_POSITIONS.length * 20)).toBeGreaterThan(0.95);
    expect(overall(make('GK', 80, 1), 'ST')).toBeLessThan(45);
    expect(overall(make('ST', 80, 1), 'GK')).toBeLessThan(40);
  });

  it('gives players of the same level different profiles', () => {
    const paces = Array.from({ length: 60 }, (_, i) => make('ST', 70, i).attributes.pace);
    const mean = paces.reduce((a, b) => a + b) / 60;
    const sd = Math.sqrt(paces.reduce((s, v) => s + (v - mean) ** 2, 0) / 60);
    expect(sd).toBeGreaterThan(4);
    expect(sd).toBeLessThan(16);
  });

  it('is deterministic', () => {
    expect(make('CM', 66, 3)).toEqual(make('CM', 66, 3));
  });
});

describe('development curve', () => {
  it('rises to the peak, then falls, without jumps', () => {
    for (const pos of ALL_POSITIONS) {
      for (const curve of ['early', 'normal', 'late'] as Curve[]) {
        const at = (age: number) => ageAbility(75, age, pos, curve);
        let best = 0;
        for (let age = 15; age < 39; age += 0.25) {
          best = Math.max(best, at(age));
          expect(Math.abs(at(age + 1) - at(age)), `${pos} ${curve} ${age}`).toBeLessThanOrEqual(6);
        }
        expect(best).toBeCloseTo(75, 0);
        expect(at(17)).toBeLessThan(70);
        expect(at(37)).toBeLessThan(70);
      }
    }
    expect(ageAbility(75, 19, 'CM', 'early')).toBeGreaterThan(ageAbility(75, 19, 'CM', 'late'));
    expect(ageAbility(75, 32, 'GK', 'normal')).toBeGreaterThan(ageAbility(75, 32, 'ST', 'normal'));
  });

  it('spreads curves about 25/50/25', () => {
    const n = 4000;
    const count = { early: 0, normal: 0, late: 0 };
    for (let i = 0; i < n; i++) count[curveOf(`p_${i}`)]++;
    expect(count.early / n).toBeCloseTo(0.25, 1);
    expect(count.normal / n).toBeCloseTo(0.5, 1);
    expect(count.late / n).toBeCloseTo(0.25, 1);
  });
});

import { describe, expect, it } from 'vitest';
import { Rng, hashSeed } from '../src/core/rng';
import {
  addDays, ageOn, formatDate, fromYMD, nextWeekday, seasonEnd, seasonLabel, seasonOf, seasonStart, toYMD, weekday,
} from '../src/core/calendar';

describe('Rng', () => {
  it('is deterministic for the same seed and diverges for different seeds', () => {
    const a = new Rng(42);
    const b = new Rng(42);
    const c = new Rng(43);
    const sa = Array.from({ length: 5 }, () => a.nextUint32());
    const sb = Array.from({ length: 5 }, () => b.nextUint32());
    const sc = Array.from({ length: 5 }, () => c.nextUint32());
    expect(sa).toEqual(sb);
    expect(sa).not.toEqual(sc);
  });

  it('restores exactly from a saved state', () => {
    const a = new Rng('save-test');
    for (let i = 0; i < 100; i++) a.next();
    const restored = new Rng(a.state);
    expect(Array.from({ length: 10 }, () => restored.next())).toEqual(Array.from({ length: 10 }, () => a.next()));
  });

  it('keeps forked streams independent of later calls on the parent', () => {
    const p1 = new Rng(7);
    const p2 = new Rng(7);
    const f1 = p1.fork('transfers');
    const f2 = p2.fork('transfers');
    p1.next();
    expect(f1.next()).toBe(f2.next());
  });

  it('produces sane distributions', () => {
    const r = new Rng(1);
    const n = 200_000;
    let sum = 0;
    let sumSq = 0;
    let pois = 0;
    let lo = Infinity;
    let hi = -Infinity;
    for (let i = 0; i < n; i++) {
      const x = r.next();
      lo = Math.min(lo, x);
      hi = Math.max(hi, x);
      const g = r.normal(0, 1);
      sum += g;
      sumSq += g * g;
      pois += r.poisson(1.35);
    }
    expect(lo).toBeGreaterThanOrEqual(0);
    expect(hi).toBeLessThan(1);
    expect(Math.abs(sum / n)).toBeLessThan(0.01);
    expect(Math.abs(sumSq / n - 1)).toBeLessThan(0.02);
    expect(Math.abs(pois / n - 1.35)).toBeLessThan(0.01);
  });

  it('int is inclusive and weighted respects weights', () => {
    const r = new Rng(5);
    const seen = new Set<number>();
    for (let i = 0; i < 1000; i++) seen.add(r.int(1, 3));
    expect([...seen].sort()).toEqual([1, 2, 3]);
    let heavy = 0;
    for (let i = 0; i < 10_000; i++) if (r.weighted(['a', 'b'], (x) => (x === 'a' ? 9 : 1)) === 'a') heavy++;
    expect(heavy / 10_000).toBeGreaterThan(0.87);
    expect(heavy / 10_000).toBeLessThan(0.93);
  });

  it('hashSeed returns four uint32 values', () => {
    for (const v of hashSeed('abc')) expect(v).toBe(v >>> 0);
  });
});

describe('calendar', () => {
  it('round-trips dates and knows weekdays', () => {
    expect(fromYMD(2000, 1, 1)).toBe(0);
    const d = fromYMD(2026, 7, 1);
    expect(toYMD(d)).toEqual({ year: 2026, month: 7, day: 1 });
    expect(weekday(d)).toBe(2); // 1 July 2026 is a Wednesday
    expect(toYMD(addDays(fromYMD(2028, 2, 28), 1))).toEqual({ year: 2028, month: 2, day: 29 });
    expect(weekday(nextWeekday(d, 5))).toBe(5);
  });

  it('handles seasons and ages', () => {
    expect(seasonOf(fromYMD(2027, 6, 30))).toBe(2026);
    expect(seasonOf(fromYMD(2027, 7, 1))).toBe(2027);
    expect(seasonEnd(2026) - seasonStart(2026)).toBe(364);
    expect(seasonLabel(2026)).toBe('2026/27');
    expect(ageOn(fromYMD(2000, 7, 2), fromYMD(2026, 7, 1))).toBe(25);
    expect(ageOn(fromYMD(2000, 7, 1), fromYMD(2026, 7, 1))).toBe(26);
  });

  it('formats in both languages', () => {
    expect(formatDate(fromYMD(2026, 8, 15), 'en')).toMatch(/15 Aug 2026/);
    expect(formatDate(fromYMD(2026, 8, 15), 'tr')).toMatch(/15 Ağu 2026/);
  });
});

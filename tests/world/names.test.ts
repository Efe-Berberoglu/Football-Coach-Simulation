import { describe, expect, it } from 'vitest';
import { Rng } from '../../src/core/rng';
import { BADGE_SYMBOLS, NAME_POOLS, NAME_STYLES, clubAbbr, clubName, personName, townName } from '../../src/world/names';

describe('name pools', () => {
  it('are large enough and free of duplicates', () => {
    for (const style of NAME_STYLES) {
      const { first, last, towns, clubPatterns } = NAME_POOLS[style];
      expect(first.length, `${style} first`).toBeGreaterThanOrEqual(150);
      expect(last.length, `${style} last`).toBeGreaterThanOrEqual(200);
      expect(towns.length, `${style} towns`).toBeGreaterThanOrEqual(45);
      expect(clubPatterns.length).toBeGreaterThanOrEqual(8);
      for (const list of [first, last, towns, clubPatterns]) expect(new Set(list).size).toBe(list.length);
      for (const p of clubPatterns) expect(p).toContain('{town}');
    }
    expect(new Set(BADGE_SYMBOLS).size).toBeGreaterThanOrEqual(24);
  });

  it('rarely repeats a full name among 3,500 players', () => {
    const rng = new Rng(11);
    const names = Array.from({ length: 3500 }, (_, i) => {
      const { firstName, lastName } = personName(NAME_STYLES[i % NAME_STYLES.length]!, rng);
      return `${firstName} ${lastName}`;
    });
    // Independent draws: about 600 per style over 30,000+ combinations.
    expect(1 - new Set(names).size / names.length).toBeLessThan(0.02);
  });

  it('never repeats towns or abbreviations, even past the list', () => {
    const rng = new Rng(2);
    const towns = new Set<string>();
    const abbrs = new Set<string>();
    for (let i = 0; i < 300; i++) {
      const style = NAME_STYLES[i % 2]!;
      const { name, shortName } = clubName(style, townName(style, rng, towns), rng);
      expect(shortName.length).toBeGreaterThan(0);
      expect(clubAbbr(name, abbrs)).toMatch(/^[A-Z]{3}$/);
    }
    expect(towns.size).toBe(300);
    expect(abbrs.size).toBe(300);
    expect(clubAbbr('Şığözü SK', new Set())).toBe('SIG');
  });
});

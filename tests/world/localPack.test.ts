import { describe, expect, it } from 'vitest';
import { defaultWorldConfig, worldGenerator } from '../../src/world/generate';
import { applyLocalPack } from '../../src/world/localPack';

const fresh = () => worldGenerator.generate(defaultWorldConfig({ seed: 12, lang: 'en', managerName: 'T' }));

describe('local data pack (M4.5)', () => {
  it('gives every nation a stable code and every club a head coach', () => {
    const s = fresh();
    expect(Object.values(s.nations).map((n) => n.code).sort()).toEqual(
      ['BEL', 'ENG', 'ESP', 'FRA', 'GER', 'GRE', 'ITA', 'KSA', 'POR', 'TUR', 'USA'],
    );
    expect(Object.values(s.clubs).every((c) => (c.managerName ?? '').length > 3)).toBe(true);
  });

  it('renames leagues and clubs strongest first, and skips what does not fit', () => {
    const s = fresh();
    const nation = Object.values(s.nations).find((n) => n.code === 'ENG')!;
    const top = Object.values(s.competitions).find((c) => c.type === 'league' && c.nationId === nation.id && c.tier === 1)!;
    const strongest = top.clubIds.map((id) => s.clubs[id]!).sort((a, b) => b.reputation - a.reputation)[0]!;
    const takenAbbr = Object.values(s.clubs).find((c) => c.id !== strongest.id)!.abbr;
    const result = applyLocalPack(s, {
      leagues: [{ nation: 'ENG', tier: 1, name: 'Alpha League' }, { nation: 'XXX', tier: 1, name: 'Nowhere' }],
      clubs: [{ nation: 'ENG', tier: 1, clubs: [
        { name: 'Alpha Town', abbr: takenAbbr, colors: { primary: '#112233', secondary: 'red' }, manager: 'A. Coach', stadium: 'Alpha Park' },
      ] }],
    });
    expect(result).toEqual({ leagues: 1, clubs: 1 });
    expect(top.name).toBe('Alpha League');
    expect(strongest.name).toBe('Alpha Town');
    expect(strongest.shortName).toBe('Alpha Town');
    expect(strongest.managerName).toBe('A. Coach');
    expect(strongest.stadium.name).toBe('Alpha Park');
    // A taken abbreviation and a bad colour are ignored.
    expect(strongest.abbr).not.toBe(takenAbbr);
    expect(strongest.colors.secondary).not.toBe('red');
    const abbrs = Object.values(s.clubs).map((c) => c.abbr);
    expect(new Set(abbrs).size).toBe(abbrs.length);
  });
});

import { describe, expect, it } from 'vitest';
import { marketValue } from '../../src/career/valuation';
import { ageOn, seasonStart } from '../../src/core/calendar';
import { Rng } from '../../src/core/rng';
import type { Club, GameState, Player } from '../../src/core/types';
import { SCHEMA_VERSION } from '../../src/core/types';
import { pickLineup } from '../../src/engine/lineup';
import { overall } from '../../src/engine/ratings';
import { defaultWorldConfig, worldGenerator } from '../../src/world/generate';

const config = (seed: number) => defaultWorldConfig({ seed, lang: 'tr', managerName: 'Test' });
const state: GameState = worldGenerator.generate(config(1));
const clubs = Object.values(state.clubs);
const squad = (c: Club): Player[] => c.squadIds.map((id) => state.players[id]!);
const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
const best11 = (c: Club) => mean(squad(c).map((p) => overall(p)).sort((a, b) => b - a).slice(0, 11));
const leagues = Object.values(state.competitions).filter((c) => c.type === 'league');

describe('world', () => {
  it('is the same for the same seed and different for another', () => {
    expect(worldGenerator.generate(config(1))).toEqual(state);
    expect(Object.values(worldGenerator.generate(config(2)).clubs).map((c) => c.name)).not.toEqual(clubs.map((c) => c.name));
  }, 60_000);

  it('survives a JSON round trip', () => {
    expect(JSON.parse(JSON.stringify(state))).toEqual(state);
  });

  it('has the planned size and structure', () => {
    expect(state.schemaVersion).toBe(SCHEMA_VERSION);
    expect(state.date).toBe(seasonStart(state.seasonId));
    expect(state.rngState).not.toEqual(new Rng(1).state);
    expect(state.manager.clubId).toBeUndefined();
    // M4.1: 11 countries, 16 leagues (5 countries with two tiers), 314 clubs, cups in the 5 two-tier countries.
    expect(Object.keys(state.nations)).toHaveLength(11);
    expect(leagues).toHaveLength(16);
    expect(clubs).toHaveLength(314);
    expect(Object.keys(state.players).length).toBeGreaterThan(7500);
    expect(Object.keys(state.players).length).toBeLessThan(11500);
    expect(Object.values(state.competitions).filter((c) => c.type === 'cup')).toHaveLength(5);
    for (const [id, c] of Object.entries(state.competitions)) {
      expect(c.id).toBe(id);
      const n = c.clubIds.length;
      const meetings = c.rules.kind === 'league' ? c.rules.meetings : 2;
      // Leagues: every pairing once per meeting. Cups: only the first round is drawn, which trims the field to a power of two.
      expect(c.fixtureIds.length).toBe(c.type === 'league' ? (n * (n - 1) * meetings) / 2 : n - 2 ** Math.floor(Math.log2(n)));
      for (const f of c.fixtureIds) expect(state.fixtures[f]!.competitionId).toBe(id);
    }
  });

  it('links promotion and relegation both ways', () => {
    const [top, second] = leagues.filter((l) => l.nationId === state.manager.nationId).sort((a, b) => a.tier! - b.tier!);
    if (top!.rules.kind !== 'league' || second!.rules.kind !== 'league') throw new Error('not leagues');
    expect(top!.rules.relegation).toEqual({ toCompetitionId: second!.id, count: 3 });
    expect(second!.rules.promotion).toEqual({ toCompetitionId: top!.id, count: 3 });
    expect(top!.rules.promotion).toBeUndefined();
    expect(second!.rules.relegation).toBeUndefined();
  });

  it('has unique names and abbreviations', () => {
    expect(new Set(clubs.map((c) => c.abbr)).size).toBe(clubs.length);
    expect(new Set(clubs.map((c) => c.name)).size).toBe(clubs.length);
    for (const c of clubs) {
      expect(c.abbr).toMatch(/^[A-Z]{3}$/);
      expect(c.colors.primary).toMatch(/^#[0-9a-f]{6}$/i);
      expect(c.colors.primary).not.toBe(c.colors.secondary);
    }
    const names = Object.values(state.players).map((p) => `${p.firstName} ${p.lastName}`);
    console.log(`duplicate names: ${(100 * (1 - new Set(names).size / names.length)).toFixed(2)} %`);
    expect(1 - new Set(names).size / names.length).toBeLessThan(0.02);
  });

  it('gives every club a legal, deep squad that can field a team', () => {
    for (const c of clubs) {
      const s = squad(c);
      const count = (...pos: string[]) => s.filter((p) => pos.includes(p.primaryPosition)).length;
      expect(s).toHaveLength(25);
      expect(count('GK')).toBeGreaterThanOrEqual(2);
      expect(count('CB')).toBeGreaterThanOrEqual(4);
      expect(count('LB', 'LWB')).toBeGreaterThanOrEqual(2);
      expect(count('RB', 'RWB')).toBeGreaterThanOrEqual(2);
      expect(count('DM', 'CM', 'AM')).toBeGreaterThanOrEqual(6);
      expect(count('ST')).toBeGreaterThanOrEqual(3);
      expect(pickLineup(s, c.tactics).slots).toHaveLength(11);
      expect(c.youthIds).toHaveLength(8);
      for (const p of s) {
        expect(p.contract!.clubId).toBe(c.id);
        expect(p.contract!.endDate).toBeGreaterThan(state.date);
        expect(p.youth ?? false).toBe(false);
        expect(p.value).toBe(marketValue(p, state.date));
      }
      for (const id of c.youthIds) {
        const p = state.players[id]!;
        expect(p.youth).toBe(true);
        expect(ageOn(p.birthDate, state.date)).toBeLessThanOrEqual(18);
      }
    }
    const everyone = clubs.flatMap((c) => [...c.squadIds, ...c.youthIds]);
    expect(new Set(everyone).size).toBe(everyone.length);
    const free = Object.values(state.players).filter((p) => !p.contract);
    expect(free).toHaveLength(150);
    expect(free.every((p) => p.value === 0)).toBe(true);
  });

  it('has a realistic age pyramid', () => {
    const ages = clubs.flatMap(squad).map((p) => ageOn(p.birthDate, state.date));
    expect(mean(ages)).toBeGreaterThan(25);
    expect(mean(ages)).toBeLessThan(27.5);
    const share = (lo: number, hi: number) => ages.filter((a) => a >= lo && a <= hi).length / ages.length;
    expect(share(0, 20)).toBeGreaterThan(0.06);
    expect(share(21, 29)).toBeGreaterThan(0.5);
    expect(share(33, 50)).toBeLessThan(0.12);
  });

  it('places each division in its ability band, with better clubs on top', () => {
    const main = leagues.filter((l) => l.nationId === state.manager.nationId).sort((a, b) => a.tier! - b.tier!);
    const level = (i: number) => main[i]!.clubIds.map((id) => state.clubs[id]!);
    const top = level(0), second = level(1);
    const t = top.map(best11), s = second.map(best11);
    console.log(`best-11 top: ${Math.max(...t).toFixed(1)}..${Math.min(...t).toFixed(1)}, second: ${Math.max(...s).toFixed(1)}..${Math.min(...s).toFixed(1)}`);
    expect(mean(t)).toBeGreaterThan(68);
    expect(mean(t)).toBeLessThan(75);
    expect(mean(t) - mean(s)).toBeGreaterThan(4);
    expect(Math.max(...t) - Math.min(...t)).toBeGreaterThan(8);
    const ranked = [...top].sort((a, b) => b.reputation - a.reputation).map(best11);
    expect(mean(ranked.slice(0, 5))).toBeGreaterThan(mean(ranked.slice(-5)) + 5);
  });

  it('starts with sound finances', () => {
    const shares: number[] = [];
    for (const c of clubs) {
      const league = state.competitions[c.leagueId]!;
      if (league.rules.kind !== 'league') throw new Error('not a league');
      const wages = squad(c).reduce((sum, p) => sum + p.contract!.wage, 0);
      const homeGames = league.clubIds.length - 1;
      const prizes = league.rules.prizeMoneyByPosition;
      const revenue = c.finances.sponsorPerSeason + league.rules.tvMoneyPerClub + mean(prizes) +
        homeGames * c.stadium.capacity * 0.8 * c.finances.ticketPrice;
      shares.push((wages * 52) / revenue);
      expect(prizes).toHaveLength(league.clubIds.length);
      expect(c.finances.wageBudget).toBeGreaterThan(wages);
      expect(c.finances.transferBudget).toBeGreaterThan(0);
      for (const v of [c.finances.balance, c.finances.ticketPrice, c.finances.wageBudget, c.stadium.capacity]) expect(Number.isInteger(v)).toBe(true);
    }
    shares.sort((a, b) => a - b);
    console.log(`wages/revenue: min ${shares[0]!.toFixed(2)} median ${shares[65]!.toFixed(2)} max ${shares.at(-1)!.toFixed(2)}`);
    expect(mean(shares)).toBeGreaterThan(0.5);
    expect(mean(shares)).toBeLessThan(0.68);
    expect(shares.at(-1)!).toBeLessThan(0.95);
  });
});

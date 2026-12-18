/// <reference types="node" />
/** Plays whole careers unattended and checks that the world stays healthy. Run: npm run soak */
import { describe, expect, it } from 'vitest';
import { advance, playUserMatch } from '../../src/career/advance';
import { apply, startCareer } from '../../src/career/commands';
import { expectedRevenue, wageBill } from '../../src/career/finance';
import { ACADEMY_SIZE } from '../../src/career/youth';
import { GROUPS, groupOf, squadOf, type Group } from '../../src/career/squads';
import { ageOn } from '../../src/core/calendar';
import type { GameState, Msg } from '../../src/core/types';
import { overall } from '../../src/engine/ratings';
import { encodeState } from '../../src/save/store';
import en from '../../src/ui/i18n/en.json';
import { defaultWorldConfig, worldGenerator } from '../../src/world/generate';

const SEASONS = Number(process.env.SOAK_SEASONS ?? 10);
const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / Math.max(1, v.length);

export function checkInvariants(state: GameState): void {
  const owner = new Map<string, string>();
  for (const club of Object.values(state.clubs)) {
    for (const id of [...club.squadIds, ...club.youthIds]) {
      expect(owner.has(id), `${id} is in two squads`).toBe(false);
      owner.set(id, club.id);
      const p = state.players[id];
      expect(p, `${id} is missing`).toBeDefined();
      expect(p!.contract?.clubId).toBe(club.id);
      expect(p!.retired ?? false).toBe(false);
    }
    const squad = squadOf(state, club);
    expect(squad.length, club.name).toBeGreaterThanOrEqual(23);
    expect(squad.length, club.name).toBeLessThanOrEqual(club.id === state.manager.clubId ? 40 : 28);
    for (const g of Object.keys(GROUPS) as Group[]) {
      expect(squad.filter((p) => groupOf(p) === g).length, `${club.name} ${g}`).toBeGreaterThanOrEqual(GROUPS[g].min);
    }
    // Yearly intakes (DECISIONS 2026-12-18): the class arrives in spring, graduates leave in July,
    // so the academy is near ACADEMY_SIZE rather than exactly at it.
    expect(club.youthIds.length).toBeGreaterThanOrEqual(2);
    expect(club.youthIds.length).toBeLessThanOrEqual(ACADEMY_SIZE + 2);
    expect(Number.isInteger(club.reputation)).toBe(true);
    expect(state.competitions[club.leagueId]!.clubIds).toContain(club.id);
  }
  for (const p of Object.values(state.players)) {
    if (p.contract) expect(owner.get(p.id)).toBe(p.contract.clubId);
    for (const v of Object.values(p.attributes)) expect(v >= 1 && v <= 99 && Number.isInteger(v)).toBe(true);
    for (const v of [p.value, p.condition.fitness, p.condition.morale, p.condition.sharpness]) expect(Number.isFinite(v)).toBe(true);
  }
  const leagueClubs = Object.values(state.competitions).filter((c) => c.type === 'league').flatMap((c) => c.clubIds);
  expect(new Set(leagueClubs).size).toBe(leagueClubs.length);
  expect(leagueClubs).toHaveLength(314);
  const messages = state.inbox.flatMap((m): Msg[] => [m.title, m.body]).concat(state.manager.objectives.map((o) => o.text));
  for (const m of messages) expect(Object.keys(en), m.key).toContain(m.key);
}

/** Club money: the share deep in debt and the median wage bill against expected revenue. */
function money(state: GameState) {
  const clubs = Object.values(state.clubs);
  const ratios = clubs.map((c) => (wageBill(state, c).players * 52) / expectedRevenue(state, c).total).sort((a, b) => a - b);
  const inDebt = clubs.filter((c) => c.finances.balance < -expectedRevenue(state, c).total).length / clubs.length;
  const rich = clubs.filter((c) => c.finances.balance > 3 * expectedRevenue(state, c).total).length / clubs.length;
  return { wageShare: ratios[Math.floor(ratios.length / 2)] ?? 0, wageShareP90: ratios[Math.floor(ratios.length * 0.9)] ?? 0, inDebt, rich };
}

function snapshot(state: GameState) {
  const top = Object.values(state.competitions).find((c) => c.nationId === state.manager.nationId && c.tier === 1)!;
  const all = Object.values(state.clubs).flatMap((c) => squadOf(state, c));
  const best11 = (ids: string[]) => mean(ids.map((id) => mean(squadOf(state, state.clubs[id]!).map((p) => overall(p)).sort((a, b) => b - a).slice(0, 11))));
  const ages = all.map((p) => ageOn(p.birthDate, state.date));
  return {
    season: state.seasonId, top11: best11(top.clubIds), all11: best11(Object.keys(state.clubs)), squadAvg: mean(all.map((p) => overall(p))),
    age: mean(ages), u21: ages.filter((a) => a <= 20).length / ages.length, over32: ages.filter((a) => a >= 33).length / ages.length,
    best: Math.max(...all.map((p) => overall(p))), over80: all.filter((p) => overall(p) >= 80).length,
    players: Object.keys(state.players).length, free: Object.values(state.players).filter((p) => !p.contract && !p.retired).length,
    meanWage: mean(all.map((p) => p.contract!.wage)), meanValue: mean(all.map((p) => p.value)) / 1e6, ...money(state), moves: state.transfers.history.filter((t) => t.date === state.date).length,
    fees: state.transfers.history.filter((t) => t.date === state.date && t.fee > 0).length,
  };
}

describe(`${SEASONS}-season soak`, () => {
  const state = worldGenerator.generate(defaultWorldConfig({ seed: 7, lang: 'tr', managerName: 'Soak' }));
  const main = Object.values(state.competitions).find((c) => c.nationId === state.manager.nationId && c.tier === 2)!;
  startCareer(state, main.clubIds[4]!);
  const rows = [snapshot(state)];

  it('plays every season to the end with a healthy world', () => {
    const stops: Record<string, number> = {};
    let ms = 0;
    let sackings = 0;
    for (let season = 0; season < SEASONS; season++) {
      const start = performance.now();
      for (let guard = 0; ; guard++) {
        expect(guard).toBeLessThan(200);
        const r = advance(state, 'nextStop');
        stops[r.stop.kind] = (stops[r.stop.kind] ?? 0) + 1;
        if (r.stop.kind === 'userMatch') playUserMatch(state, r.stop.refId!);
        else if (r.stop.kind === 'seasonEnd') break;
        else if (r.stop.kind === 'decision' && !state.manager.clubId && state.manager.jobOffers?.[0]) {
          // Sacked: take the first job, like a player would.
          console.log(`sacked in ${state.seasonId}, moving to ${state.manager.jobOffers[0].clubId}`);
          expect(apply(state, { type: 'acceptJob', clubId: state.manager.jobOffers[0].clubId }).ok).toBe(true);
          sackings += 1;
        }
        else if (r.stop.kind === 'news' || r.stop.kind === 'transferEvent' || r.stop.kind === 'jobOffer') { /* news: counted above, read and go on */ }
        else throw new Error(`Unexpected stop ${r.stop.kind}`);
      }
      ms += performance.now() - start;
      // Budget from docs/ARCHITECTURE.md: under 3 MB compressed after 10 seasons.
      if (season === 9) expect(encodeState(state).length, 'save after 10 seasons').toBeLessThan(4_000_000); // 4 MB for the 314-club world (M4.1, DECISIONS)
      checkInvariants(state);
      rows.push(snapshot(state));
    }
    console.log(rows.map((r) => Object.entries(r).map(([k, v]) => `${k}=${Number.isInteger(v) ? v : v.toFixed(2)}`).join(' ')).join('\n'));
    console.log(`ms per season: ${(ms / SEASONS).toFixed(0)}, stops: ${JSON.stringify(stops)}, save: ${(encodeState(state).length / 1e6).toFixed(2)} MB`);
    console.log(state.manager.history.map((h) => `${h.seasonId}: ${h.position} in ${state.competitions[h.competitionId]!.shortName} ${h.trophies.length}`).join(' | '));
    expect(ms / SEASONS).toBeLessThan(5000);
    expect(state.history).toHaveLength(SEASONS);
  }, 60_000 + SEASONS * 10_000);

  it('keeps quality, ages and squads stable', () => {
    const first = rows[0]!;
    for (const r of rows.slice(1)) {
      expect(Math.abs(r.top11 - first.top11), `top division ${r.season}`).toBeLessThan(2);
      expect(Math.abs(r.squadAvg - first.squadAvg), `all squads ${r.season}`).toBeLessThan(2);
      expect(r.age).toBeGreaterThan(24.5);
      expect(r.age).toBeLessThan(27.5);
      expect(r.over32).toBeLessThan(0.12);
      expect(r.best).toBeLessThan(96);
      expect(r.best).toBeGreaterThan(82);
      // About 40 players a club stays the ceiling: 5200 for 130 clubs, 12600 for 314 (M4.1).
    expect(r.players).toBeLessThan(12600);
    }
    // The market neither inflates nor deflates: values and wages change less than 3 % a season.
    const last = rows.at(-1)!;
    const yearly = (a: number, b: number) => Math.abs((b / a) ** (1 / (rows.length - 1)) - 1);
    expect(yearly(first.meanValue, last.meanValue)).toBeLessThan(0.03);
    expect(yearly(first.meanWage, last.meanWage)).toBeLessThan(0.03);
    // Money neither drains nor piles up across the world.
    for (const r of rows) {
      expect(r.inDebt).toBeLessThan(0.1);
      expect(r.rich).toBeLessThan(0.4);
    }
  });

  it('makes no absurd deals', () => {
    const deals = state.transfers.history.filter((t) => t.fee > 0 && t.value !== undefined && t.value > 0);
    expect(deals.length).toBeGreaterThan(100);
    const ratios = deals.map((t) => t.fee / t.value!);
    console.log(`fee/value: min ${Math.min(...ratios).toFixed(2)} max ${Math.max(...ratios).toFixed(2)} over ${deals.length} deals`);
    for (const r of ratios) {
      expect(r).toBeGreaterThanOrEqual(0.5);
      expect(r).toBeLessThanOrEqual(2.5);
    }
  });
});

import { beforeEach, describe, expect, it } from 'vitest';
import { advance, IMPORTANT_NEWS, playUserMatch, userFixtureToday } from '../../src/career/advance';
import { apply, career, startCareer, wageDemand } from '../../src/career/commands';
import { applyOverallChange, developMonth, expectedChange } from '../../src/career/development';
import { matchContext, recordReport, teamSheet } from '../../src/career/match';
import { leagueTable } from '../../src/career/rollover';
import { squadOf } from '../../src/career/squads';
import { fromYMD } from '../../src/core/calendar';
import { Rng } from '../../src/core/rng';
import type { GameState, MatchReport, Player } from '../../src/core/types';
import { quickSim } from '../../src/engine/quick';
import { overall, rawOverall } from '../../src/engine/ratings';
import { decodeState, encodeState } from '../../src/save/store';
import { defaultWorldConfig, worldGenerator } from '../../src/world/generate';

const fresh = encodeState((() => {
  const s = worldGenerator.generate(defaultWorldConfig({ seed: 3, lang: 'tr', managerName: 'T' }));
  startCareer(s, Object.values(s.competitions)[0]!.clubIds[8]!);
  return s;
})());
let state: GameState;
beforeEach(() => { state = decodeState(fresh); });
const myClub = () => state.clubs[state.manager.clubId!]!;
const mine = () => squadOf(state, myClub());

/** Continues until the user's next match day. */
function toMatch(s: GameState = state): string {
  const r = advance(s, 'nextMatch');
  expect(r.stop.kind).toBe('userMatch');
  return r.stop.refId!;
}

describe('startCareer', () => {
  it('sets a line-up, objectives and a welcome message', () => {
    expect(state.manager.lineup!.slots).toHaveLength(11);
    // The club's identity adds youth or finance objectives (tests/career/board.test.ts).
    expect(state.manager.objectives.map((o) => o.kind).slice(0, 2)).toEqual(['leaguePosition', 'cupRound']);
    expect(state.manager.objectives.reduce((s, o) => s + o.weight, 0)).toBeCloseTo(1, 1);
    expect(state.inbox.at(-1)!.title.key).toBe('inbox.welcome.title');
  });
});

describe('advance', () => {
  it('moves one day at a time, or stops on the day of the next match', () => {
    const start = state.date;
    expect(advance(state, 'nextDay')).toMatchObject({ from: start, to: start + 1, stop: { kind: 'none' } });
    const id = toMatch();
    expect(state.fixtures[id]!.date).toBe(state.date);
    expect(advance(state, 'nextDay').to).toBe(state.date); // blocked until the match is played
    playUserMatch(state, id);
    expect(userFixtureToday(state)).toBeUndefined();
    expect(Object.values(state.fixtures).filter((f) => f.date <= state.date && !f.result)).toHaveLength(0);
    expect(state.recentReports[id]).toBeDefined();
  });

  it('waits for an unread decision', () => {
    state.settings.smartStops = 'off'; // news stops are tested below
    state.inbox.at(-1)!.requiresAction = true;
    expect(advance(state, 'nextStop').stop.kind).toBe('decision');
    expect(apply(state, { type: 'markRead', inboxId: state.inbox.at(-1)!.id }).ok).toBe(true);
    expect(advance(state, 'nextStop').stop.kind).toBe('userMatch');
  });

  it('stops for news by the setting, and never with smart stops off', () => {
    const seen = new Set<string>();
    for (let i = 0; i < 400 && seen.size < 2; i++) {
      const r = advance(state, 'nextStop');
      if (r.stop.kind === 'userMatch') playUserMatch(state, r.stop.refId!);
      else if (r.stop.kind === 'decision') apply(state, { type: 'markRead', inboxId: r.stop.refId! });
      else if (r.stop.kind === 'news' || r.stop.kind === 'transferEvent') {
        const m = state.inbox.find((x) => x.id === r.stop.refId)!;
        const key = m.title.key.replace(/^inbox\./, '').replace(/\.title$/, '');
        expect(IMPORTANT_NEWS.has(key)).toBe(true);
        seen.add(key);
      } else if (r.stop.kind === 'seasonEnd') break;
    }
    expect(seen.size).toBeGreaterThan(0);
    state.settings.smartStops = 'off';
    for (let i = 0; i < 60; i++) {
      const r = advance(state, 'nextStop');
      expect(['news', 'transferEvent']).not.toContain(r.stop.kind);
      if (r.stop.kind === 'userMatch') playUserMatch(state, r.stop.refId!);
      else if (r.stop.kind === 'decision') apply(state, { type: 'markRead', inboxId: r.stop.refId! });
      else break;
    }
  });

  it('continues identically from a save', () => {
    for (let i = 0; i < 4; i++) playUserMatch(state, toMatch());
    const copy = decodeState(encodeState(state));
    for (const s of [state, copy]) for (let i = 0; i < 6; i++) playUserMatch(s, toMatch(s));
    expect(JSON.stringify(copy)).toBe(JSON.stringify(state));
  });

  it('plays a full season: complete tables, realistic goals, a working rollover', () => {
    state.settings.smartStops = 'off'; // news stops are tested in 'stops for news'
    const seasonId = state.seasonId;
    const second = Object.values(state.competitions)[1]!;
    for (;;) {
      const before = Object.values(state.fixtures);
      const r = advance(state, 'nextStop');
      if (r.stop.kind === 'userMatch') { playUserMatch(state, r.stop.refId!); continue; }
      expect(r.stop.kind).toBe('seasonEnd');
      const league = before.filter((f) => state.competitions[f.competitionId]!.type === 'league');
      expect(league.every((f) => f.result)).toBe(true);
      const goals = league.reduce((s, f) => s + f.result!.homeGoals + f.result!.awayGoals, 0) / league.length;
      expect(goals).toBeGreaterThan(2.6);
      expect(goals).toBeLessThan(2.95);
      break;
    }
    const record = state.history[0]!;
    expect(record.seasonId).toBe(seasonId);
    // 16 leagues and 5 cups (M4.1).
    expect(Object.keys(record.champions)).toHaveLength(21);
    const promoted = record.finalTables[second.id]!.slice(0, 3).map((r) => r.clubId);
    const top = Object.values(state.competitions)[0]!;
    for (const id of promoted) expect(top.clubIds).toContain(id);
    for (const [id, table] of Object.entries(record.finalTables)) {
      const rules = state.competitions[id]!.rules;
      const meetings = rules.kind === 'league' ? rules.meetings : 2;
      for (const row of table) expect(row.played).toBe((table.length - 1) * meetings);
    }
    expect(record.awards.every((a) => a.name)).toBe(true);
    expect(state.date).toBe(fromYMD(seasonId + 1, 7, 1));
    expect(state.seasonId).toBe(seasonId + 1);
    expect(leagueTable(state, top).every((r) => r.played === 0)).toBe(true);
    expect(state.manager.history).toHaveLength(1);
    expect(state.manager.objectives.every((o) => o.status === 'pending')).toBe(true);
  }, 30_000);
});

describe('match results', () => {
  const play = (change?: (r: MatchReport) => void) => {
    const fixture = state.fixtures[toMatch()]!;
    const report = quickSim.simulate(matchContext(state, fixture.id), new Rng(1));
    change?.(report);
    recordReport(state, fixture, report, new Rng(2));
    return { fixture, report };
  };

  it('stores statistics for everyone who played', () => {
    const { fixture, report } = play();
    for (const [id, minutes] of Object.entries(report.minutes)) {
      const line = state.players[id]!.seasonStats[fixture.competitionId]!;
      expect(line).toMatchObject({ apps: 1, minutes });
    }
    const total = (k: 'goals' | 'starts') => Object.keys(report.minutes).reduce((s, id) => s + state.players[id]!.seasonStats[fixture.competitionId]![k], 0);
    expect(total('goals')).toBe(report.summary.goals.filter((g) => !g.ownGoal).length);
    expect(total('starts')).toBe(22);
    expect(fixture.result!.attendance).toBeGreaterThan(0);
    expect(() => recordReport(state, fixture, report, new Rng(2))).toThrow();
  });

  it('bans a player after a red card and after the fifth yellow, and lets the ban run out', () => {
    const [a, b] = state.manager.lineup!.slots.slice(1, 3).map((s) => state.players[s.playerId]!);
    b!.condition.yellowCards = 4;
    play((r) => {
      r.events = r.events.filter((e) => e.type !== 'red' && e.type !== 'secondYellow');
      r.events.push({ minute: 80, type: 'red', team: 'home', playerId: a!.id });
      r.cards = [{ playerId: a!.id, kind: 'red' }, { playerId: b!.id, kind: 'yellow' }];
    });
    expect(a!.condition.suspendedMatches).toBeGreaterThanOrEqual(2);
    expect(b!.condition).toMatchObject({ suspendedMatches: 1, yellowCards: 0 });
    advance(state, 'nextDay');
    const id = toMatch();
    const sheet = teamSheet(state, myClub().id);
    expect(Object.keys(sheet.players)).not.toContain(b!.id);
    playUserMatch(state, id);
    expect(b!.condition.suspendedMatches).toBe(0);
  });

  it("keeps the user's line-up and replaces only unavailable players", () => {
    const saved = state.manager.lineup!;
    const out = saved.slots[5]!;
    state.players[out.playerId]!.condition.injury = { type: 'injury.knee', startDate: state.date, returnDate: state.date + 50, severity: 'moderate' };
    const { lineup } = teamSheet(state, myClub().id);
    lineup.slots.forEach((s, i) => {
      if (i === 5) expect(s.playerId).not.toBe(out.playerId);
      else expect(s).toEqual(saved.slots[i]);
    });
    expect(new Set([...lineup.slots.map((s) => s.playerId), ...lineup.bench]).size).toBe(11 + lineup.bench.length);
    expect(state.manager.lineup).toBe(saved); // he returns once fit
  });
});

describe('commands', () => {
  it('accepts a legal line-up and explains illegal ones', () => {
    const lineup = state.manager.lineup!;
    expect(career.apply(state, { type: 'setLineup', lineup })).toEqual({ ok: true });
    const error = (change: (l: typeof lineup) => void) => {
      const copy = structuredClone(lineup);
      change(copy);
      return apply(state, { type: 'setLineup', lineup: copy }).error?.key;
    };
    expect(error((l) => { l.slots[1]!.playerId = l.slots[2]!.playerId; })).toBe('error.lineupDuplicate');
    expect(error((l) => { l.slots[1]!.playerId = 'p_unknown'; })).toBe('error.lineupForeign');
    expect(error((l) => { l.slots.pop(); })).toBe('error.lineupShape');
    expect(error((l) => { l.tactics.pressing = 9; })).toBe('error.lineupShape');
  });

  it('picks a line-up for another formation and keeps the other tactics', () => {
    const { tactics } = state.manager.lineup!;
    const formation = tactics.formation === '3-5-2' ? '4-3-3' : '3-5-2';
    expect(apply(state, { type: 'autoPickLineup', formation })).toEqual({ ok: true });
    expect(state.manager.lineup!.tactics).toEqual({ ...tactics, formation });
    expect(career.apply(state, { type: 'setLineup', lineup: state.manager.lineup! })).toEqual({ ok: true });
  });

  it('negotiates contracts within the wage budget', () => {
    const p = mine()[0]!;
    const demand = wageDemand(p, myClub(), 'important');
    const offer = (wage: number, years = 3) => apply(state, { type: 'offerContract', playerId: p.id, terms: { wage, years, role: 'important' } });
    myClub().finances.wageBudget *= 2;
    expect(offer(demand * 0.5).error).toMatchObject({ key: 'error.wageTooLow', params: { wage: demand } });
    expect(offer(demand, 9).error?.key).toBe('error.contractYears');
    expect(offer(demand)).toEqual({ ok: true });
    expect(p.contract).toMatchObject({ wage: demand, role: 'important', endDate: fromYMD(2030, 6, 30) });
    myClub().finances.wageBudget = 1;
    expect(offer(demand).error?.key).toBe('error.wageBudget');
  });

  it('never throws for unknown ids or features that are not ready', () => {
    expect(apply(state, { type: 'releasePlayer', playerId: 'x' }).ok).toBe(false);
    expect(apply(state, { type: 'promoteYouth', playerId: 'x' }).ok).toBe(false);
    const other = Object.values(state.players).find((p) => p.contract && p.contract.clubId !== state.manager.clubId)!;
    expect(apply(state, { type: 'listPlayer', playerId: mine()[0]!.id, kind: 'loan' }).error?.key).toBe('error.notAvailable');
    expect(apply(state, { type: 'makeOffer', playerId: other.id, fee: 1, loan: {} as never }).error?.key).toBe('error.notAvailable');
    const keeper = mine().filter((p) => p.primaryPosition === 'GK');
    expect(apply(state, { type: 'releasePlayer', playerId: keeper[0]!.id }).ok).toBe(true);
    expect(apply(state, { type: 'releasePlayer', playerId: keeper[1]!.id }).error?.key).toBe('error.squadTooThin');
  });
});

describe('development', () => {
  const average = (pick: (p: Player) => boolean, run: (p: Player) => number) => {
    const list = Object.values(state.players).filter(pick);
    expect(list.length).toBeGreaterThan(50);
    return list.reduce((s, p) => s + run(p), 0) / list.length;
  };
  const age = (p: Player) => (state.date - p.birthDate) / 365.25;

  it('grows the young, more so when they play, and ages the old', () => {
    const young = (p: Player) => age(p) < 20;
    const often = average(young, (p) => expectedChange(p, state.date, 1, 1));
    const never = average(young, (p) => expectedChange(p, state.date, 1, 0));
    expect(often).toBeGreaterThan(2);
    expect(never).toBeLessThan(often * 0.65);
    expect(average((p) => age(p) > 33 && p.primaryPosition !== 'GK', (p) => expectedChange(p, state.date, 1, 1))).toBeLessThan(-1);
  });

  it('makes potential a possibility, not a promise', () => {
    const teens = Object.values(state.players).filter((p) => age(p) < 18 && p.potential >= 70).slice(0, 150);
    expect(teens.length).toBeGreaterThan(50);
    /** Share of the ceiling reached after ten years in the same circumstances. */
    const reached = (minutes: number, character: number) => teens.map((teen) => {
      const p = structuredClone(teen);
      Object.assign(p.personality, { professionalism: character, ambition: character });
      const rng = new Rng(`grow:${p.id}`);
      for (let month = 0; month < 120; month++) developMonth(p, state.date + Math.round(month * 30.4), minutes, rng);
      return overall(p) / p.potential;
    }).sort((a, b) => a - b);
    const median = (v: number[]) => v[Math.floor(v.length / 2)]!;
    const [ideal, usual, wasted] = [reached(0.9, 17), reached(0.4, 11), reached(0.05, 5)];
    console.log(`share of potential: ideal ${median(ideal).toFixed(3)} usual ${median(usual).toFixed(3)} (${usual[15]!.toFixed(3)}..${usual.at(-15)!.toFixed(3)}) wasted ${median(wasted).toFixed(3)}`);
    expect(median(ideal)).toBeGreaterThan(0.94);
    expect(median(usual)).toBeGreaterThan(0.85);
    expect(median(usual)).toBeLessThan(0.95);
    expect(median(wasted)).toBeLessThan(median(usual) - 0.04);
    expect(Math.max(...ideal)).toBeLessThanOrEqual(1.03);
  });

  it('turns an overall change into attribute changes of the same size', () => {
    const rng = new Rng(5);
    for (const delta of [1.5, -1.5]) {
      const got = average((p) => age(p) > 21 && age(p) < 30 && overall(p) < 85, (p) => {
        const before = rawOverall(p.attributes, p.primaryPosition);
        applyOverallChange(p, delta, age(p), rng);
        return rawOverall(p.attributes, p.primaryPosition) - before;
      });
      expect(Math.abs(got - delta)).toBeLessThan(0.1);
    }
  });
});

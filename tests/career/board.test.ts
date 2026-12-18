import { beforeEach, describe, expect, it } from 'vitest';
import { advance, playUserMatch } from '../../src/career/advance';
import { checkJob, identityOf, makeJobOffers, monthlyBoard, objectiveMet, seasonReview, setObjectives, WARN_LEVEL } from '../../src/career/board';
import { apply, startCareer } from '../../src/career/commands';
import { attendanceShare, expectedRevenue, fairTicketPrice, forecast, moveBudget, START_WAGE_SHARE, wageBill, WAGE_SHARE_CAP, weeklyMoney } from '../../src/career/finance';
import { fromYMD } from '../../src/core/calendar';
import type { Club, GameState } from '../../src/core/types';
import { decodeState, encodeState } from '../../src/save/store';
import { defaultWorldConfig, worldGenerator } from '../../src/world/generate';

const fresh = encodeState((() => {
  const s = worldGenerator.generate(defaultWorldConfig({ seed: 21, lang: 'tr', managerName: 'T' }));
  startCareer(s, Object.values(s.competitions)[0]!.clubIds[8]!);
  return s;
})());
let state: GameState;
const club = (): Club => state.clubs[state.manager.clubId!]!;
beforeEach(() => { state = decodeState(fresh); });

describe('finances', () => {
  it('pays wages, staff, running costs and sponsors on Mondays only, and books them for the user', () => {
    while (new Date(Date.UTC(2000, 0, 1 + state.date)).getUTCDay() !== 1) state.date += 1;
    const before = club().finances.balance;
    const { players, staff } = wageBill(state, club());
    weeklyMoney(state);
    const kinds = club().finances.ledger.map((e) => e.kind);
    expect(kinds).toEqual(expect.arrayContaining(['wages', 'staffWages', 'facilities', 'sponsor', 'merch']));
    expect(club().finances.ledger.find((e) => e.kind === 'wages')!.amount).toBe(-players);
    expect(club().finances.ledger.find((e) => e.kind === 'staffWages')!.amount).toBe(-staff);
    const net = club().finances.ledger.reduce((s, e) => s + e.amount, 0);
    expect(club().finances.balance - before).toBe(net);
    state.date += 1;
    const after = club().finances.balance;
    weeklyMoney(state);
    expect(club().finances.balance).toBe(after);
    const other = Object.values(state.clubs).find((c) => c.id !== club().id)!;
    expect(other.finances.ledger).toHaveLength(0);
  });

  it('empties seats when tickets cost more than fans accept', () => {
    const c = club();
    const away = Object.values(state.clubs).find((x) => x.id !== c.id)!;
    c.finances.ticketPrice = fairTicketPrice(state, c);
    const fair = attendanceShare(state, c, away, 0);
    c.finances.ticketPrice *= 3;
    expect(attendanceShare(state, c, away, 0)).toBeLessThan(fair * 0.75);
    c.finances.ticketPrice = 1;
    expect(attendanceShare(state, c, away, 0)).toBeGreaterThanOrEqual(fair);
  });

  it('keeps the wage budget within 70 % of revenue and charges the transfer budget for more', () => {
    const c = club();
    const cap = (WAGE_SHARE_CAP * expectedRevenue(state, c).total) / 52;
    expect(moveBudget(state, c, cap * 1.01)).toBe('budgetRange');
    expect(moveBudget(state, c, Math.min(wageBill(state, c).players, cap) - 1)).toBe('budgetRange');
    c.finances.transferBudget = 10_000_000;
    const before = c.finances.wageBudget;
    const want = Math.min(cap, before + 10_000);
    expect(moveBudget(state, c, want)).toBeUndefined();
    expect(c.finances.transferBudget).toBe(10_000_000 - (Math.round(want) - before) * 52);
    expect(apply(state, { type: 'setBudgets', wageBudget: cap * 2 }).error?.key).toBe('error.budgetRange');
  });

  it('forecasts three seasons from today', () => {
    const f = forecast(state, club());
    expect(f).toHaveLength(3);
    expect(f[2]!.balance - f[1]!.balance).toBe(f[0]!.revenue - f[0]!.costs);
  });

  it('keeps the books balanced over a season: every ledger line moved the balance', () => {
    const start = club().finances.balance;
    advance(state, 'nextDay');
    for (let i = 0; i < 120 && state.date < fromYMD(2026, 12, 1); i++) {
      const r = advance(state, 'nextStop');
      if (r.stop.kind === 'userMatch') playUserMatch(state, r.stop.refId!);
    }
    const ledger = club().finances.ledger;
    expect(ledger.some((e) => e.kind === 'gate')).toBe(true);
    expect(ledger.some((e) => e.kind === 'tv')).toBe(true);
    expect(club().finances.balance - start).toBe(ledger.reduce((s, e) => s + e.amount, 0));
  });
});

describe('board', () => {
  it('derives an identity and sets weighted objectives that fit it', () => {
    const c = club();
    c.aiProfile.transferStyle = 'youth';
    expect(identityOf(state, c)).toBe('academy');
    setObjectives(state);
    expect(state.manager.objectives.map((o) => o.kind)).toContain('youth');
    expect(state.manager.objectives.reduce((s, o) => s + o.weight, 0)).toBeCloseTo(1, 1);
    c.aiProfile.transferStyle = 'winNow';
    c.reputation = 100;
    expect(identityOf(state, c)).toBe('ambitious');
    const academyTarget = state.manager.objectives[0]!.target;
    setObjectives(state);
    expect(state.manager.objectives.map((o) => o.kind)).not.toContain('finance');
    expect(state.manager.objectives[0]!.target).toBeLessThanOrEqual(academyTarget);
  });

  it('judges the finance objective by the balance', () => {
    setObjectives(state);
    const money = state.manager.objectives.find((o) => o.kind === 'finance');
    if (!money) return;
    club().finances.balance = money.target;
    expect(objectiveMet(state, money, [], 0)).toBe(true);
    club().finances.balance = money.target - 1;
    expect(objectiveMet(state, money, [], 0)).toBe(false);
  });

  it('keeps reasons for confidence changes, and a strict board reacts harder', () => {
    state.manager.objectives = [{ id: 'b', kind: 'leaguePosition', target: 1, weight: 1, status: 'pending', text: { key: 'x' } }];
    const table = state.competitions[club().leagueId]!.clubIds.map((clubId) => ({ clubId })) as never;
    state.manager.boardConfidence = 60;
    seasonReview(state, table, 0, 0);
    const normal = 60 - state.manager.boardConfidence;
    expect(state.manager.boardReasons?.league).toBeLessThan(0);
    state.manager.boardConfidence = 60;
    state.manager.boardReasons = {};
    state.settings.boardPatience = 'strict';
    seasonReview(state, table, 0, 0);
    expect(60 - state.manager.boardConfidence).toBeGreaterThan(normal);
  });

  it('warns first and sacks only after the warning, then offers jobs', () => {
    state.manager.boardConfidence = WARN_LEVEL + 1;
    checkJob(state);
    expect(state.manager.warnedOn).toBeUndefined();
    state.manager.boardConfidence = 5;
    checkJob(state);
    expect(state.manager.warnedOn).toBe(state.date);
    expect(state.inbox.at(-1)!.title.key).toBe('inbox.boardWarning.title');
    expect(state.manager.clubId).toBeDefined();
    state.date += 10;
    checkJob(state);
    expect(state.manager.clubId).toBeDefined();
    state.date += 40;
    checkJob(state);
    expect(state.manager.clubId).toBeUndefined();
    expect(state.inbox.some((m) => m.title.key === 'inbox.sacked.title')).toBe(true);
    expect(state.manager.jobOffers!.length).toBeGreaterThan(0);
    // The world goes on without a club, and Continue stops for the offers.
    expect(advance(state, 'nextStop').stop.kind).toBe('decision');
    expect(state.manager.jobOffers!.length).toBeGreaterThan(0);
    const pick = state.manager.jobOffers![0]!.clubId;
    expect(apply(state, { type: 'acceptJob', clubId: 'nope' }).error?.key).toBe('error.noJobOffer');
    expect(apply(state, { type: 'acceptJob', clubId: pick }).ok).toBe(true);
    expect(state.manager.clubId).toBe(pick);
    expect(advance(state, 'nextStop').stop.kind).not.toBe('decision');
    expect(state.manager.objectives.length).toBeGreaterThan(0);
  });

  it('recovers: confidence back above the line clears the warning', () => {
    state.manager.boardConfidence = 5;
    checkJob(state);
    state.manager.boardConfidence = 40;
    checkJob(state);
    expect(state.manager.warnedOn).toBeUndefined();
  });

  it('lets the manager resign and pick from offers', () => {
    const old = state.manager.clubId;
    expect(apply(state, { type: 'resign' }).ok).toBe(true);
    expect(state.manager.clubId).toBeUndefined();
    expect(state.manager.jobOffers!.every((o) => o.clubId !== old)).toBe(true);
    makeJobOffers(state, 2);
    expect(state.manager.jobOffers).toHaveLength(2);
  });

  it('moves confidence monthly with the standing', () => {
    state.date = fromYMD(2026, 10, 1);
    setObjectives(state);
    state.manager.boardConfidence = 60;
    monthlyBoard(state);
    expect(state.manager.boardConfidence).toBeGreaterThanOrEqual(0);
  });
});

describe('starting wages', () => {
  it('starts every club with wages within its revenue', () => {
    for (const c of Object.values(state.clubs)) {
      const share = (wageBill(state, c).players * 52) / expectedRevenue(state, c).total;
      expect(share).toBeLessThanOrEqual(START_WAGE_SHARE + 0.001);
      expect(c.finances.wageBudget).toBeGreaterThanOrEqual(wageBill(state, c).players * 0.99);
    }
  });
});
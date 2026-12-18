/**
 * Club money through the season: wages and sponsors weekly, TV money monthly, gate receipts per
 * home match, prize money at the end. Every club's balance moves; only the user's club keeps a
 * ledger, so saves stay small. Budgets are set from expected revenue (GDD "Finances and board").
 */

import { toYMD, weekday } from '../core/calendar';
import type { Club, Competition, Fixture, GameState, LedgerKind, TableRow } from '../core/types';
import { squadOf } from './squads';
import { roundMoney } from './valuation';

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Wages may take at most this share of expected revenue. */
export const WAGE_SHARE_CAP = 0.7;
/** Running the stadium, training ground and offices, as a share of expected revenue. */
export const RUNNING_COST_SHARE = 0.3;
/** TV money is paid in ten monthly parts, August to May. */
const TV_MONTHS = new Set([8, 9, 10, 11, 12, 1, 2, 3, 4, 5]);

const leagueOf = (state: GameState, club: Club): Competition | undefined => state.competitions[club.leagueId];

function book(state: GameState, club: Club, kind: LedgerKind, amount: number): void {
  if (amount === 0) return;
  club.finances.balance += amount;
  if (club.id !== state.manager.clubId) return;
  const last = club.finances.ledger.at(-1);
  // Same kind on the same day: one line.
  if (last && last.date === state.date && last.kind === kind) last.amount += amount;
  else club.finances.ledger.push({ date: state.date, kind, amount });
}

/** Weekly running costs. */
export const runningCost = (state: GameState, club: Club): number => Math.round((expectedRevenue(state, club).total * RUNNING_COST_SHARE) / 52);

/** Weekly wages of players and staff. */
export function wageBill(state: GameState, club: Club): { players: number; staff: number } {
  return {
    players: squadOf(state, club).reduce((s, p) => s + (p.contract?.wage ?? 0), 0),
    staff: club.staff.reduce((s, m) => s + m.wage, 0),
  };
}

/** Merchandise: a few percent of sponsorship, more for famous clubs. */
export const merchPerSeason = (club: Club): number => Math.round(club.finances.sponsorPerSeason * 0.12 * (club.reputation / 100));

/** The price most fans accept at this club; a higher price empties seats. */
export function fairTicketPrice(state: GameState, club: Club): number {
  const homeGames = Math.max(1, (leagueOf(state, club)?.clubIds.length ?? 20) - 1);
  return Math.max(5, Math.round((club.finances.sponsorPerSeason * 1.25) / (homeGames * club.stadium.capacity * 0.8)));
}

/** Share of seats sold: reputation of both sides, and the ticket price against the fair price. */
export function attendanceShare(state: GameState, home: Club, away: Club, noise: number): number {
  const price = clamp(fairTicketPrice(state, home) / Math.max(1, home.finances.ticketPrice), 0.2, 3) ** 0.35;
  return clamp((0.5 + home.reputation / 220 + away.reputation / 500 + noise) * price, 0.15, 1);
}

export interface RevenueForecast {
  gate: number;
  tv: number;
  prize: number;
  sponsor: number;
  merch: number;
  total: number;
}

/** What a season should bring in, with a mid-table finish. */
export function expectedRevenue(state: GameState, club: Club): RevenueForecast {
  const league = leagueOf(state, club);
  const rules = league?.rules.kind === 'league' ? league.rules : undefined;
  const homeGames = Math.max(1, (league?.clubIds.length ?? 20) - 1);
  const gate = Math.round(homeGames * club.stadium.capacity * 0.8 * club.finances.ticketPrice);
  const tv = rules?.tvMoneyPerClub ?? 0;
  const prize = rules?.prizeMoneyByPosition[Math.floor(rules.prizeMoneyByPosition.length / 2)] ?? 0;
  const sponsor = club.finances.sponsorPerSeason;
  const merch = merchPerSeason(club);
  return { gate, tv, prize, sponsor, merch, total: gate + tv + prize + sponsor + merch };
}

/** Monday: wages and running costs out, sponsor and merchandise in. */
export function weeklyMoney(state: GameState): void {
  if (weekday(state.date) !== 0) return;
  for (const club of Object.values(state.clubs)) {
    const { players, staff } = wageBill(state, club);
    book(state, club, 'wages', -players);
    book(state, club, 'staffWages', -staff);
    book(state, club, 'facilities', -runningCost(state, club));
    book(state, club, 'sponsor', Math.round(club.finances.sponsorPerSeason / 52));
    book(state, club, 'merch', Math.round(merchPerSeason(club) / 52));
  }
}

/** First of the month in the season: a tenth of the TV money. */
export function monthlyMoney(state: GameState): void {
  const { day, month } = toYMD(state.date);
  if (day !== 1 || !TV_MONTHS.has(month)) return;
  for (const club of Object.values(state.clubs)) {
    const league = leagueOf(state, club);
    if (league?.rules.kind === 'league') book(state, club, 'tv', Math.round(league.rules.tvMoneyPerClub / 10));
  }
}

/** Gate receipts go to the home side. */
export function gateMoney(state: GameState, fixture: Fixture): void {
  const home = state.clubs[fixture.homeId];
  const crowd = fixture.result?.attendance ?? 0;
  if (home) book(state, home, 'gate', Math.round(crowd * home.finances.ticketPrice));
}

/** League prize money by final position. */
export function prizeMoney(state: GameState, tables: Record<string, TableRow[]>): void {
  for (const comp of Object.values(state.competitions)) {
    if (comp.rules.kind !== 'league') continue;
    const prizes = comp.rules.prizeMoneyByPosition;
    (tables[comp.id] ?? []).forEach((row, i) => {
      const club = state.clubs[row.clubId];
      if (club) book(state, club, 'prize', prizes[i] ?? 0);
    });
  }
}

/**
 * New season: a fresh ledger, a wage budget within WAGE_SHARE_CAP of expected revenue, and a
 * transfer budget from revenue and spare cash that shrinks when the club is in debt.
 */
export function setBudgets(state: GameState): void {
  for (const club of Object.values(state.clubs)) {
    const revenue = expectedRevenue(state, club).total;
    const f = club.finances;
    f.ledger = [];
    // AI owners put cash beyond two seasons' revenue into the grounds and the offices.
    if (club.id !== state.manager.clubId && f.balance > 2 * revenue) f.balance -= Math.round((f.balance - 2 * revenue) * 0.4);
    const cap = (WAGE_SHARE_CAP * revenue) / 52;
    const bill = wageBill(state, club).players;
    f.wageBudget = Math.round(Math.min(cap, Math.max(bill * 1.08, revenue * 0.62 / 52)));
    const debt = Math.max(0, -f.balance);
    // Cash beyond a season's revenue is put to work, so money does not pile up.
    const spare = Math.max(0, f.balance - revenue) * 0.3;
    const grown = Math.min(revenue * 0.35, f.transferBudget + revenue * 0.14) + spare;
    f.transferBudget = roundMoney(Math.max(0, grown - debt * 0.5));
  }
}

/**
 * The user moves money between the budgets: each weekly unit of wages costs 52 of transfer money,
 * and lowering the wage budget gives the money back.
 * Returns an error key, or undefined when done.
 */
export function moveBudget(state: GameState, club: Club, wageBudget: number): string | undefined {
  const f = club.finances;
  const cap = (WAGE_SHARE_CAP * expectedRevenue(state, club).total) / 52;
  const bill = wageBill(state, club).players;
  // Over the cap already, the budget can only come down to the cap.
  if (!Number.isFinite(wageBudget) || wageBudget < Math.min(bill, cap) || wageBudget > cap) return 'budgetRange';
  const transfer = f.transferBudget - (Math.round(wageBudget) - f.wageBudget) * 52;
  if (transfer < 0) return 'budgetRange';
  f.wageBudget = Math.round(wageBudget);
  f.transferBudget = Math.round(transfer);
  return undefined;
}

/** Three seasons ahead at today's wages and revenue. */
export function forecast(state: GameState, club: Club): { seasonId: number; revenue: number; costs: number; balance: number }[] {
  const revenue = expectedRevenue(state, club).total;
  const { players, staff } = wageBill(state, club);
  const costs = (players + staff + runningCost(state, club)) * 52;
  let balance = club.finances.balance;
  return [1, 2, 3].map((i) => {
    balance += revenue - costs;
    return { seasonId: state.seasonId + i - 1, revenue, costs, balance };
  });
}

/** Wage bills above this share of expected revenue are scaled down when a new game starts. */
export const START_WAGE_SHARE = 0.62;

/**
 * New game: generated wages follow club reputation, which leaves some clubs paying most of their
 * revenue in wages. Scale those squads down to START_WAGE_SHARE so every club starts able to pay
 * its way with room under the 70 % cap.
 */
export function balanceStartingWages(state: GameState): void {
  for (const club of Object.values(state.clubs)) {
    const revenue = expectedRevenue(state, club).total;
    const cap = (START_WAGE_SHARE * revenue) / 52;
    const squad = squadOf(state, club);
    const bill = squad.reduce((s, p) => s + (p.contract?.wage ?? 0), 0);
    if (bill <= cap || bill === 0) continue;
    const factor = cap / bill;
    for (const p of squad) if (p.contract) p.contract.wage = Math.max(1, Math.round(p.contract.wage * factor));
    // Budget at the 70 % cap leaves room to sign players.
    club.finances.wageBudget = Math.round((WAGE_SHARE_CAP * revenue) / 52);
  }
}
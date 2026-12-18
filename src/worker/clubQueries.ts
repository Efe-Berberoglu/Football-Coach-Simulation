/** The club office screen: finances, board and job offers. */

import { identityOf } from '../career/board';
import { expectedRevenue, fairTicketPrice, forecast, runningCost, WAGE_SHARE_CAP, wageBill } from '../career/finance';
import type { GameState } from '../core/types';
import type { ClubOfficeView } from './views';

export function clubOffice(state: GameState): ClubOfficeView {
  const m = state.manager;
  const club = m.clubId ? state.clubs[m.clubId] : undefined;
  const jobOffers = (m.jobOffers ?? []).flatMap((o) => {
    const c = state.clubs[o.clubId];
    return c ? [{ clubId: c.id, name: c.name, reputation: c.reputation, league: state.competitions[c.leagueId]?.name ?? '', until: o.until }] : [];
  });
  if (!club) return { club: null, identity: null, finances: null, board: null, jobOffers };
  const f = club.finances;
  const revenue = expectedRevenue(state, club);
  const bill = wageBill(state, club);
  const totals = new Map<string, number>();
  for (const e of f.ledger) totals.set(e.kind, (totals.get(e.kind) ?? 0) + e.amount);
  return {
    club: { id: club.id, name: club.name, reputation: club.reputation },
    identity: identityOf(state, club),
    finances: {
      balance: f.balance, transferBudget: f.transferBudget, wageBudget: f.wageBudget,
      wageBill: bill.players, wageCap: Math.round((WAGE_SHARE_CAP * revenue.total) / 52),
      wageMin: Math.min(bill.players, Math.round((WAGE_SHARE_CAP * revenue.total) / 52)),
      staffWages: bill.staff, runningCost: runningCost(state, club),
      ticketPrice: f.ticketPrice, fairTicketPrice: fairTicketPrice(state, club),
      revenue,
      season: [...totals].map(([kind, amount]) => ({ kind, amount })).sort((a, b) => b.amount - a.amount),
      forecast: forecast(state, club),
    },
    board: {
      confidence: Math.round(m.boardConfidence),
      warned: m.warnedOn !== undefined,
      patience: state.settings.boardPatience ?? 'normal',
      reasons: Object.entries(m.boardReasons ?? {})
        .flatMap(([reason, delta]) => (delta ? [{ reason, delta: Math.round(delta) }] : []))
        .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta)),
      objectives: structuredClone(m.objectives),
    },
    jobOffers,
  };
}
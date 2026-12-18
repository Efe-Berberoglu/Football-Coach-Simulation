/** What the transfer screens read: search, the hub with all offers, and one player's talks. */

import { ageOn } from '../core/calendar';
import type { GameState, Id, Player, SquadRole, TransferOffer } from '../core/types';
import { overall } from '../engine/ratings';
import { GROUPS, groupOf, squadOf } from '../career/squads';
import type { Group } from '../career/squads';
import {
  MAX_SELL_ON, MIN_INTEREST, PRE_CONTRACT_DAYS, expectedGoals, talkRounds, clubOf, userAskingPrice, contractDemand, interest, isScouted, naturalRole, openBid, userClubOf,
} from '../career/transfers';
import { marketValue } from '../career/valuation';
import { clubRef, playerRow } from './queries';
import type { OfferView, TransferFilter, TransferHubView, TransferTalkView, TransferTarget } from './views';

const ROLES: readonly SquadRole[] = ['star', 'important', 'rotation', 'backup', 'prospect'];

function wageRoom(state: GameState): number {
  const club = userClubOf(state);
  if (!club) return 0;
  return club.finances.wageBudget - squadOf(state, club).reduce((s, p) => s + (p.contract?.wage ?? 0), 0);
}

function scoutState(state: GameState, id: Id): TransferTarget['scouted'] {
  const ready = state.transfers.scouted?.[id];
  return ready === undefined ? 'no' : ready <= state.date ? 'yes' : 'pending';
}

function target(state: GameState, p: Player): TransferTarget {
  const club = userClubOf(state);
  const own = club !== undefined && p.contract?.clubId === club.id;
  const role = club && !own ? naturalRole(state, club, p) : (p.contract?.role ?? 'backup');
  return {
    ...playerRow(state, p), value: marketValue(p, state.date), asking: userAskingPrice(state, p),
    interest: club && !own ? interest(state, p, club, role).score : 100,
    listed: state.transfers.listed?.[p.id] !== undefined, shortlisted: state.transfers.shortlist.includes(p.id),
    scouted: scoutState(state, p.id), ...(p.contract && !own ? { club: clubRef(state, p.contract.clubId) } : {}),
    ...(p.contract && p.contract.endDate - state.date <= PRE_CONTRACT_DAYS && !own ? { preContract: true } : {}),
  };
}

const LIMIT = 80;

export function transferSearch(state: GameState, f: TransferFilter): TransferTarget[] {
  const club = userClubOf(state);
  const text = f.text?.trim().toLocaleLowerCase('tr');
  const found: Player[] = [];
  for (const p of Object.values(state.players)) {
    if (p.retired || p.youth || (club && p.contract?.clubId === club.id)) continue;
    if (f.freeOnly && p.contract) continue;
    if (f.group && groupOf(p) !== f.group) continue;
    const age = ageOn(p.birthDate, state.date);
    if ((f.minAge !== undefined && age < f.minAge) || (f.maxAge !== undefined && age > f.maxAge)) continue;
    const ovr = overall(p);
    if (f.minOverall !== undefined && ovr < f.minOverall) continue;
    if (f.maxValue !== undefined && marketValue(p, state.date) > f.maxValue) continue;
    if (text && !`${p.firstName} ${p.lastName} ${p.knownAs ?? ''}`.toLocaleLowerCase('tr').includes(text)) continue;
    found.push(p);
  }
  const rated = found.map((p) => ({ p, o: overall(p) })).sort((a, b) => b.o - a.o || (a.p.id < b.p.id ? -1 : 1));
  return rated.slice(0, LIMIT).map(({ p }) => target(state, p));
}

function offerView(state: GameState, o: TransferOffer): OfferView | null {
  const p = state.players[o.playerId];
  if (!p) return null;
  const incoming = o.toClubId === state.manager.clubId;
  const other = incoming ? o.fromClubId : o.toClubId;
  return {
    id: o.id, direction: incoming ? 'in' : 'out', playerId: p.id, player: playerRow(state, p),
    ...(other && state.clubs[other] ? { club: clubRef(state, other) } : {}),
    fee: o.fee, installments: o.installments ?? 1, round: o.round, ...(o.sellOnPct ? { sellOnPct: o.sellOnPct } : {}), status: o.status, date: o.createdDate, expires: o.expiresDate,
    ...(o.counterFee !== undefined ? { counterFee: o.counterFee } : {}), ...(o.reason ? { reason: o.reason } : {}),
    ...(o.contract ? { contract: { ...o.contract } } : {}), ...(o.preContract ? { preContract: true } : {}),
  };
}

const views = (state: GameState, list: TransferOffer[]) => list.map((o) => offerView(state, o)).filter((v): v is OfferView => v !== null);

export function transferHub(state: GameState): TransferHubView {
  const club = userClubOf(state);
  const offers = [...state.transfers.offers].reverse();
  const mine = club?.id;
  const listed = Object.keys(state.transfers.listed ?? {}).map((id) => state.players[id]).filter((p): p is Player => p?.contract?.clubId === mine);
  const recent = state.transfers.history.filter((t) => t.fee > 0).slice(-25).reverse().map((t) => ({
    date: t.date, playerId: t.playerId, player: state.players[t.playerId] ? `${state.players[t.playerId]!.firstName} ${state.players[t.playerId]!.lastName}` : '?',
    fee: t.fee, to: clubRef(state, t.toClubId), ...(t.fromClubId ? { from: clubRef(state, t.fromClubId) } : {}),
  }));
  return {
    window: state.transfers.window, budget: club?.finances.transferBudget ?? 0, wageRoom: wageRoom(state),
    shortlist: state.transfers.shortlist.map((id) => state.players[id]).filter((p): p is Player => p !== undefined && !p.retired).map((p) => target(state, p)),
    outgoing: views(state, offers.filter((o) => o.fromClubId === mine)),
    incoming: views(state, offers.filter((o) => o.toClubId === mine && o.fromClubId !== mine)),
    listed: listed.map((p) => target(state, p)), recent,
    scouts: (club?.staff ?? []).filter((s) => s.role === 'scout').map((s) => ({
      id: s.id, name: s.name, ability: s.ability, ...(s.assignment ? { busyUntil: s.assignment.until } : {}),
    })),
  };
}

export function transferTalk(state: GameState, playerId: Id): TransferTalkView | null {
  const club = userClubOf(state);
  const p = state.players[playerId];
  if (!club || !p || p.retired) return null;
  if (p.contract?.clubId === club.id) return null;
  const seller = clubOf(state, p);
  const role = naturalRole(state, club, p);
  const bid = openBid(state, p.id);
  const lastTalk = [...state.transfers.offers].reverse().find((o) => o.playerId === p.id && o.fromClubId === club.id);
  const group = groupOf(p) as Group;
  return {
    target: target(state, p), naturalRole: role, interest: interest(state, p, club, role), minInterest: MIN_INTEREST,
    demands: Object.fromEntries(ROLES.map((r) => [r, contractDemand(state, p, club, r)])) as Record<SquadRole, number>,
    window: state.transfers.window, budget: club.finances.transferBudget, wageRoom: wageRoom(state), balance: club.finances.balance,
    canBid: seller !== undefined && state.transfers.window !== null,
    canTalk: !seller || bid?.status === 'accepted' || bid?.status === 'awaitingPlayer' || (p.contract !== undefined && p.contract.endDate - state.date <= PRE_CONTRACT_DAYS),
    isFree: !seller, scoutedReport: isScouted(state, p.id),
    squadInGroup: squadOf(state, club).filter((x) => groupOf(x) === group).length, groupWant: GROUPS[group].want,
    ...(lastTalk && offerView(state, lastTalk) ? { offer: offerView(state, lastTalk)! } : {}),
    maxRounds: talkRounds(state), maxSellOn: MAX_SELL_ON, expectedGoals: expectedGoals(p),
  };
}

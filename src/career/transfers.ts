/**
 * Transfers: asking prices, club answers, player interest, contract talks, completed deals,
 * fee installments, incoming bids for the user's players and the AI's winter business.
 * Every answer carries a reason the UI can show (GDD "Transfers and contracts").
 */

import { ageOn, fromYMD, seasonEnd, seasonOf, toYMD, weekday } from '../core/calendar';
import type { Rng } from '../core/rng';
import type {
  Club, ContractOffer, GameState, Id, Msg, Player, SquadRole, TransferOffer,
} from '../core/types';
import { overall } from '../engine/ratings';
import { difficultyOf, STAR_OVERALL } from './difficulty';
import { nextId } from '../world/generate';
import { playerName, pushInbox } from './inbox';
import {
  GROUPS, assignRoles, clubLevel, groupOf, leaveClub, squadOf,
} from './squads';
import { fairWage, marketValue, roundMoney } from './valuation';

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const msg = (key: string, params?: Msg['params']): Msg => ({ key: `transfer.${key}`, ...(params ? { params } : {}) });

/** An offer stays open this many days. */
export const OFFER_DAYS = 7;
/** After this many rounds the club or the player stops talking. */
/** Talk rounds on medium difficulty; see 	alkRounds for the user's current limit. */
export const MAX_ROUNDS = 3;
/** Rounds the user has before the other side ends talks (difficulty). */
export const talkRounds = (state: GameState): number => difficultyOf(state).talkRounds;
/** Largest sell-on share a bid may offer, in percent. */
export const MAX_SELL_ON = 30;
/** What a seller counts a sell-on share as worth now, relative to its face value. */
export const SELL_ON_WORTH = 0.5;
/** Goals a season the player's position expects, to price a goal bonus. */
export function expectedGoals(player: Player): number {
  const pos = player.primaryPosition;
  return pos === 'ST' ? 12 : pos === 'LW' || pos === 'RW' || pos === 'AM' ? 7 : pos === 'CM' || pos === 'LM' || pos === 'RM' ? 3 : 1;
}
/** The player talks only when his interest is at least this. */
export const MIN_INTEREST = 30;
/** A pre-contract is possible in the last half year of a contract. */
export const PRE_CONTRACT_DAYS = 183;

const ROLE_RANK: Readonly<Record<SquadRole, number>> = { star: 4, important: 3, rotation: 2, prospect: 1.5, backup: 1 };
const ROLE_PRICE: Readonly<Record<SquadRole, number>> = { star: 1.7, important: 1.4, rotation: 1.15, prospect: 1.35, backup: 1 };
const ROLE_WAGE: Readonly<Record<SquadRole, number>> = { star: 1, important: 1, rotation: 1.05, backup: 1.15, prospect: 0.95 };

export const userClubOf = (state: GameState): Club | undefined =>
  state.manager.clubId ? state.clubs[state.manager.clubId] : undefined;
export const clubOf = (state: GameState, p: Player): Club | undefined =>
  p.contract ? state.clubs[p.contract.clubId] : undefined;

// ------------------------------------------------------------------ prices

/**
 * What the owning club wants. Key players cost more, and more again in winter; a release
 * clause caps the price; the user's transfer list sets his own price.
 */
export function askingPrice(state: GameState, player: Player): number {
  const club = clubOf(state, player);
  if (!club || !player.contract) return 0;
  const listed = state.transfers.listed?.[player.id];
  if (listed !== undefined && club.id === state.manager.clubId) return listed;
  const value = Math.max(marketValue(player, state.date), 10_000);
  const role = player.contract.role;
  const style = club.aiProfile.transferStyle;
  const styleFactor = style === 'winNow' && ROLE_RANK[role] >= 3 ? 1.1 : style === 'youth' && ageOn(player.birthDate, state.date) >= 28 ? 0.92 : 1;
  const winter = state.transfers.window === 'winter' && ROLE_RANK[role] >= 3 ? 1.2 : 1;
  const asking = roundMoney(value * ROLE_PRICE[role] * styleFactor * winter);
  return player.contract.releaseClause ? Math.min(asking, player.contract.releaseClause) : asking;
}

/** What an AI club asks the user: the asking price scaled by difficulty, still capped by a release clause. */
export function userAskingPrice(state: GameState, player: Player): number {
  const asking = askingPrice(state, player);
  if (player.contract?.clubId === state.manager.clubId) return asking;
  const scaled = roundMoney(asking * difficultyOf(state).price);
  return player.contract?.releaseClause ? Math.min(scaled, player.contract.releaseClause) : scaled;
}

/** Later installments are worth less to the seller: 5 % per extra year. */
export const effectiveFee = (fee: number, installments = 1): number => fee * (1 - 0.05 * (clamp(installments, 1, 4) - 1));

export interface ClubAnswer {
  decision: 'accept' | 'counter' | 'reject';
  counterFee?: number;
  reason: Msg;
}

/** The owning AI club's answer to a bid. */
export function clubAnswer(state: GameState, player: Player, fee: number, installments: number, round: number, sellOnPct = 0): ClubAnswer {
  const club = clubOf(state, player);
  if (!club) return { decision: 'accept', reason: msg('reason.freeAgent') };
  const group = groupOf(player);
  if (squadOf(state, club).filter((p) => groupOf(p) === group).length <= GROUPS[group].min) {
    return { decision: 'reject', reason: msg('reason.cannotReplace', { club: club.shortName }) };
  }
  const asking = userAskingPrice(state, player);
  const offered = effectiveFee(fee, installments) + fee * (clamp(sellOnPct, 0, MAX_SELL_ON) / 100) * SELL_ON_WORTH;
  const maxRounds = talkRounds(state);
  if (offered >= asking * 0.995) return { decision: 'accept', reason: msg('reason.fair', { club: club.shortName }) };
  if (offered < asking * 0.5) return { decision: 'reject', reason: msg('reason.insulting', { club: club.shortName }) };
  if (offered < asking * 0.75 || round >= maxRounds) {
    return { decision: 'reject', reason: msg(round >= maxRounds ? 'reason.tiredOfTalks' : 'reason.tooLow', { club: club.shortName }) };
  }
  const key = ROLE_RANK[player.contract?.role ?? 'backup'] >= 3;
  const counterFee = roundMoney(round >= maxRounds - 1 ? asking : (asking + offered) / 2 + asking * 0.05);
  return {
    decision: 'counter', counterFee: Math.max(counterFee, roundMoney(offered * 1.05)),
    reason: msg(key ? 'reason.counterKey' : 'reason.counter', { club: club.shortName, fee: counterFee }),
  };
}

// ------------------------------------------------------------------ player interest

export interface InterestFactor {
  key: 'reputation' | 'league' | 'role' | 'ambition' | 'loyalty' | 'careerStage' | 'freeAgent' | 'stature';
  value: number;
}

/** The role this player would earn in the club's squad by his rating. */
export function naturalRole(state: GameState, club: Club, player: Player): SquadRole {
  const mine = overall(player);
  const better = squadOf(state, club).filter((p) => p.id !== player.id && overall(p) > mine).length;
  const young = ageOn(player.birthDate, state.date) <= 20;
  return better < 3 ? 'star' : better < 11 ? 'important' : young ? 'prospect' : better < 18 ? 'rotation' : 'backup';
}

const tierOf = (state: GameState, club: Club | undefined) => (club ? (state.competitions[club.leagueId]?.tier ?? 3) : 4);

/** 0..100 and the factors behind it; the player talks from MIN_INTEREST up. */
export function interest(state: GameState, player: Player, club: Club, role: SquadRole): { score: number; factors: InterestFactor[] } {
  const current = clubOf(state, player);
  const { ambition, loyalty } = player.personality;
  const age = ageOn(player.birthDate, state.date);
  const myRep = current?.reputation ?? Math.max(1, player.reputation * 0.8);
  const repGap = club.reputation - myRep;
  const factors: InterestFactor[] = [
    { key: 'reputation', value: clamp(repGap * 0.9, -30, 25) },
    { key: 'league', value: clamp((tierOf(state, current) - tierOf(state, club)) * 7, -21, 21) },
    { key: 'role', value: clamp((ROLE_RANK[role] - ROLE_RANK[naturalRole(state, club, player)]) * 10, -30, 8) },
    { key: 'ambition', value: clamp((ambition - 11) * (repGap >= 0 ? 0.8 : -1.4), -12, 8) },
    { key: 'loyalty', value: current ? -clamp((loyalty - 8) * 1.2, 0, 14) : 0 },
    { key: 'careerStage', value: age >= 31 ? 8 : age <= 21 && ROLE_RANK[role] >= 2 ? 5 : 0 },
    { key: 'freeAgent', value: current ? 0 : 12 },
    { key: 'stature', value: -statureShortfall(state, player, club) },
  ];
  const score = Math.round(clamp(55 + factors.reduce((s, f) => s + f.value, 0), 0, 100));
  return { score, factors: factors.filter((f) => Math.abs(f.value) >= 1).map((f) => ({ ...f, value: Math.round(f.value) })) };
}

/**
 * How far a star finds the club beneath him (0 = fine). Stars only join the user's club when its
 * reputation is within the difficulty's gap of their own; each point short costs 3 interest.
 */
export function statureShortfall(state: GameState, player: Player, club: Club): number {
  if (club.id !== state.manager.clubId || overall(player) < STAR_OVERALL) return 0;
  const short = player.reputation - difficultyOf(state).starGap - club.reputation;
  return short > 0 ? Math.min(60, 10 + short * 3) : 0;
}

// ------------------------------------------------------------------ contract talks

/** Weekly wage the player asks for at this club and role. Little interest or a move means more. */
export function contractDemand(state: GameState, player: Player, club: Club, role: SquadRole): number {
  const mood = 1 + Math.max(0, 50 - player.condition.morale) / 200;
  const level = club.id === state.manager.clubId ? difficultyOf(state).wage : 1;
  const base = fairWage(overall(player), club.reputation) * ROLE_WAGE[role] * mood * level;
  if (player.contract?.clubId === club.id) return Math.round(base);
  const { score } = interest(state, player, club, role);
  const raise = player.contract ? player.contract.wage * 1.1 : 0;
  return Math.round(Math.max(base * (1 + Math.max(0, 65 - score) / 100), raise));
}

export interface PlayerAnswer {
  decision: 'accept' | 'counter' | 'reject';
  wage?: number;
  years?: number;
  reason: Msg;
}

/** How a player answers contract terms from a new club. */
export function playerAnswer(state: GameState, player: Player, club: Club, terms: ContractOffer, round: number): PlayerAnswer {
  const name = playerName(state, player.id);
  const { score } = interest(state, player, club, terms.role);
  if (score < MIN_INTEREST) return { decision: 'reject', reason: msg('reason.notInterested', { player: name }) };
  const age = ageOn(player.birthDate, state.date);
  const demand = contractDemand(state, player, club, terms.role);
  const wantsYears = age >= 30 && terms.years < 2 ? 2 : terms.years;
  const clauseBonus = terms.releaseClause && player.personality.ambition >= 14 ? 0.04 * demand : 0;
  const goalWorth = ((terms.goalBonus ?? 0) * expectedGoals(player)) / 52;
  const worth = terms.wage + (terms.signingBonus ?? 0) / (terms.years * 52) + clauseBonus + goalWorth;
  if (worth >= demand * 0.97 && wantsYears === terms.years) return { decision: 'accept', reason: msg('reason.signs', { player: name }) };
  if (round >= talkRounds(state)) return { decision: 'reject', reason: msg('reason.talksOver', { player: name }) };
  const wage = Math.max(terms.wage, roundMoney(demand - clauseBonus - goalWorth));
  return {
    decision: 'counter', wage, years: wantsYears,
    reason: msg(wantsYears !== terms.years ? 'reason.wantsYears' : 'reason.wantsWage', { player: name, wage, years: wantsYears }),
  };
}

// ------------------------------------------------------------------ completing deals

function pay(state: GameState, from: Club, to: Club | undefined, fee: number, installments: number): void {
  const parts = clamp(Math.round(installments), 1, 4);
  const first = Math.round(fee / parts);
  from.finances.balance -= first;
  from.finances.transferBudget = Math.max(0, from.finances.transferBudget - fee);
  from.finances.ledger.push({ date: state.date, kind: 'transferOut', amount: -first });
  if (to) {
    to.finances.balance += first;
    to.finances.transferBudget += Math.round(fee * 0.7);
    to.finances.ledger.push({ date: state.date, kind: 'transferIn', amount: first });
  }
  if (!to || parts === 1) return;
  const { year } = toYMD(state.date);
  for (let i = 1; i < parts; i++) {
    (state.transfers.payments ??= []).push({
      due: fromYMD(year + i, 7, 1), fromClubId: from.id, toClubId: to.id, amount: Math.round((fee - first) / (parts - 1)),
    });
  }
}

/** Moves the player, pays the first installment, records the deal and tidies up open offers. */
export function completeTransfer(
  state: GameState, buyer: Club, player: Player, fee: number, terms: ContractOffer, installments = 1, sellOnPct = 0,
): void {
  const seller = clubOf(state, player);
  const value = marketValue(player, state.date);
  pay(state, buyer, seller, fee, installments);
  paySellOn(state, player, seller, fee);
  if (seller && sellOnPct > 0) player.sellOn = { clubId: seller.id, pct: clamp(Math.round(sellOnPct), 0, MAX_SELL_ON) };
  if (terms.signingBonus) {
    buyer.finances.balance -= terms.signingBonus;
    buyer.finances.ledger.push({ date: state.date, kind: 'bonus', amount: -terms.signingBonus });
  }
  leaveClub(state, player);
  const season = seasonOf(state.date + 1);
  player.contract = {
    clubId: buyer.id, wage: Math.round(terms.wage), startDate: state.date, endDate: seasonEnd(season + terms.years - 1), role: terms.role,
    ...(terms.releaseClause ? { releaseClause: terms.releaseClause } : {}),
    ...(terms.signingBonus ? { signingBonus: terms.signingBonus } : {}),
    ...(terms.goalBonus ? { goalBonus: terms.goalBonus } : {}),
  };
  player.value = marketValue(player, state.date);
  player.condition.morale = clamp(player.condition.morale + 8, 0, 100);
  buyer.squadIds.push(player.id);
  state.transfers.history.push({
    date: state.date, playerId: player.id, toClubId: buyer.id, fee, loan: false, value, ...(seller ? { fromClubId: seller.id } : {}),
  });
  if (state.transfers.listed) delete state.transfers.listed[player.id];
  for (const o of state.transfers.offers) {
    if (o.playerId === player.id && (o.status === 'pending' || o.status === 'countered' || o.status === 'accepted' || o.status === 'awaitingPlayer')) {
      o.status = 'collapsed';
    }
  }
  for (const club of [buyer, seller]) if (club && club.id !== state.manager.clubId) assignRoles(state, club);
  if (state.manager.lineup && seller?.id === state.manager.clubId) {
    const lineup = state.manager.lineup;
    lineup.bench = lineup.bench.filter((id) => id !== player.id);
  }
}

/** A club owed a share of this sale gets it from the seller now; the share is used up. */
function paySellOn(state: GameState, player: Player, seller: Club | undefined, fee: number): void {
  const owed = player.sellOn;
  if (!owed) return;
  delete player.sellOn;
  const to = state.clubs[owed.clubId];
  if (!seller || !to || to.id === seller.id || fee <= 0) return;
  const amount = Math.round((fee * owed.pct) / 100);
  seller.finances.balance -= amount;
  seller.finances.ledger.push({ date: state.date, kind: 'transferOut', amount: -amount });
  to.finances.balance += amount;
  to.finances.ledger.push({ date: state.date, kind: 'transferIn', amount });
}

/** Pays installments that fall due today. */
export function payInstallments(state: GameState): void {
  const due = state.transfers.payments?.filter((p) => p.due <= state.date) ?? [];
  if (due.length === 0) return;
  for (const p of due) {
    const from = state.clubs[p.fromClubId];
    const to = state.clubs[p.toClubId];
    if (from) {
      from.finances.balance -= p.amount;
      from.finances.ledger.push({ date: state.date, kind: 'transferOut', amount: -p.amount });
    }
    if (to) {
      to.finances.balance += p.amount;
      to.finances.ledger.push({ date: state.date, kind: 'transferIn', amount: p.amount });
    }
  }
  state.transfers.payments = state.transfers.payments?.filter((p) => p.due > state.date);
}

/** Players who signed a pre-contract with the user join when their old contract ends. */
export function joinPreContracts(state: GameState): void {
  const club = userClubOf(state);
  for (const o of state.transfers.offers) {
    if (!o.preContract || o.status !== 'accepted' || !o.contract) continue;
    const player = state.players[o.playerId];
    if (!club || !player || player.retired) { o.status = 'collapsed'; continue; }
    completeTransfer(state, club, player, 0, o.contract);
    o.status = 'completed';
    pushInbox(state, 'transfer', 'preContractJoined', { player: playerName(state, player.id) }, [{ kind: 'player', id: player.id }]);
  }
}

// ------------------------------------------------------------------ the user's moves

export type Fail = { key: string; params?: Msg['params'] };

const openStatuses = new Set<TransferOffer['status']>(['pending', 'countered', 'accepted', 'awaitingPlayer']);

/** The user's latest open bid for this player, if any. */
export function openBid(state: GameState, playerId: Id): TransferOffer | undefined {
  const club = state.manager.clubId;
  return lastOf(state.transfers.offers, (o) => o.playerId === playerId && o.fromClubId === club && openStatuses.has(o.status));
}

const lastOf = <T>(list: readonly T[], test: (x: T) => boolean): T | undefined => list.filter(test).at(-1);

const daysLeft = (state: GameState, p: Player) => (p.contract ? p.contract.endDate - state.date : 0);

/** A bid by the user. The owning club answers at once. */
export function makeBid(state: GameState, player: Player, fee: number, installments: number, sellOnPct = 0): TransferOffer | Fail {
  const club = userClubOf(state);
  if (!club) return { key: 'noClub' };
  const seller = clubOf(state, player);
  if (!seller) return { key: 'transfer.freeAgentNoFee' };
  if (seller.id === club.id) return { key: 'transfer.ownPlayer' };
  if (!state.transfers.window) return { key: 'transfer.windowClosed' };
  if (!Number.isFinite(fee) || fee < 0 || !Number.isInteger(installments) || installments < 1 || installments > 4) return { key: 'transfer.badOffer' };
  if (!Number.isInteger(sellOnPct) || sellOnPct < 0 || sellOnPct > MAX_SELL_ON) return { key: 'transfer.badOffer' };
  if (fee > club.finances.transferBudget) return { key: 'transfer.budget' };
  const previous = state.transfers.offers.filter((o) => o.playerId === player.id && o.fromClubId === club.id && o.createdDate >= state.date - 60);
  const round = previous.filter((o) => o.status !== 'completed').length + 1;
  for (const o of previous) if (openStatuses.has(o.status)) o.status = 'withdrawn';
  const answer = clubAnswer(state, player, fee, installments, round, sellOnPct);
  const offer: TransferOffer = {
    id: nextId(state, 'o'), playerId: player.id, fromClubId: club.id, toClubId: seller.id, fee: Math.round(fee), installments, ...(sellOnPct > 0 ? { sellOnPct } : {}),
    status: answer.decision === 'accept' ? 'accepted' : answer.decision === 'counter' ? 'countered' : 'rejected',
    createdDate: state.date, expiresDate: state.date + OFFER_DAYS, round, reason: answer.reason,
    ...(answer.counterFee ? { counterFee: answer.counterFee } : {}),
  };
  state.transfers.offers.push(offer);
  return offer;
}

/**
 * Contract terms for a player of another club (after the clubs agreed), a free agent, or a
 * pre-contract in the last half year. Completes the deal when the player says yes.
 */
export function proposeContract(state: GameState, player: Player, terms: ContractOffer): TransferOffer | Fail {
  const club = userClubOf(state);
  if (!club) return { key: 'noClub' };
  if (!Number.isInteger(terms.years) || terms.years < 1 || terms.years > 5) return { key: 'contractYears' };
  if (!(terms.wage > 0) || (terms.signingBonus ?? 0) < 0 || (terms.releaseClause ?? 1) <= 0 || (terms.goalBonus ?? 0) < 0) return { key: 'transfer.badOffer' };
  const seller = clubOf(state, player);
  // Talks already under way: the clubs agreed, or the player answered with his own terms.
  const open = lastOf(state.transfers.offers, (o) => o.playerId === player.id && o.fromClubId === club.id && (o.status === 'accepted' || o.status === 'awaitingPlayer'));
  if (open?.preContract && open.status === 'accepted') return { key: 'transfer.alreadyAgreed' };
  const agreed = seller ? open : undefined;
  const preContract = seller !== undefined && (agreed?.preContract === true || (!agreed && daysLeft(state, player) <= PRE_CONTRACT_DAYS));
  if (seller && !agreed && !preContract) return { key: 'transfer.clubNotAgreed' };
  if (agreed && !preContract && !state.transfers.window) return { key: 'transfer.windowClosed' };
  const wages = squadOf(state, club).reduce((s, p) => s + (p.contract?.wage ?? 0), 0);
  if (!preContract && wages + terms.wage > club.finances.wageBudget) return { key: 'wageBudget' };
  if ((terms.signingBonus ?? 0) > club.finances.balance) return { key: 'transfer.budget' };
  const talks = state.transfers.offers.filter((o) => o.playerId === player.id && o.fromClubId === club.id && o.contract && o.createdDate >= state.date - 60);
  const round = talks.length + 1;
  const answer = playerAnswer(state, player, club, terms, round);
  const offer: TransferOffer = agreed ?? {
    id: nextId(state, 'o'), playerId: player.id, fromClubId: club.id, ...(seller ? { toClubId: seller.id } : { toClubId: '' }),
    fee: 0, status: 'pending', createdDate: state.date, expiresDate: state.date + OFFER_DAYS, round: 0,
    ...(preContract ? { preContract: true } : {}),
  };
  if (!agreed) state.transfers.offers.push(offer);
  offer.contract = { ...terms, wage: Math.round(terms.wage) };
  offer.reason = answer.reason;
  offer.round = round;
  if (answer.decision === 'accept') {
    if (preContract) {
      offer.status = 'accepted';
      pushInbox(state, 'transfer', 'preContractSigned', { player: playerName(state, player.id), date: player.contract?.endDate ?? state.date }, [{ kind: 'player', id: player.id }]);
    } else {
      completeTransfer(state, club, player, offer.fee, offer.contract, offer.installments ?? 1, offer.sellOnPct ?? 0);
      offer.status = 'completed';
    }
  } else {
    offer.status = answer.decision === 'reject' ? 'collapsed' : 'awaitingPlayer';
    if (answer.wage) offer.contract = { ...offer.contract, wage: answer.wage, years: answer.years ?? terms.years };
  }
  return offer;
}

/** The user's answer to a bid for one of his players. */
export function answerIncoming(state: GameState, offer: TransferOffer, response: 'accept' | 'reject' | 'counter', counterFee?: number): Fail | undefined {
  const club = userClubOf(state);
  const player = state.players[offer.playerId];
  const buyer = state.clubs[offer.fromClubId];
  if (!club || offer.toClubId !== club.id || offer.status !== 'pending') return { key: 'notFound' };
  for (const m of state.inbox) if (m.refs?.some((r) => r.kind === 'offer' && r.id === offer.id)) m.read = true;
  if (!player || !buyer || player.contract?.clubId !== club.id) { offer.status = 'collapsed'; return undefined; }
  if (response === 'reject') { offer.status = 'rejected'; return undefined; }
  let fee = offer.fee;
  if (response === 'counter') {
    if (counterFee === undefined || !Number.isFinite(counterFee) || counterFee <= offer.fee) return { key: 'transfer.badOffer' };
    if (counterFee > (offer.limit ?? offer.fee)) {
      offer.status = 'rejected';
      offer.reason = msg('reason.buyerWalks', { club: buyer.shortName });
      pushInbox(state, 'transfer', 'bidWithdrawn', { club: buyer.name, player: playerName(state, player.id) }, [{ kind: 'player', id: player.id }]);
      return undefined;
    }
    fee = Math.round(counterFee);
  }
  const group = groupOf(player);
  if (squadOf(state, club).filter((p) => groupOf(p) === group).length <= GROUPS[group].min) return { key: 'squadTooThin' };
  const role = naturalRole(state, buyer, player);
  if (interest(state, player, buyer, role).score < MIN_INTEREST) {
    offer.status = 'collapsed';
    offer.reason = msg('reason.notInterested', { player: playerName(state, player.id) });
    pushInbox(state, 'transfer', 'saleCollapsed', { club: buyer.name, player: playerName(state, player.id) }, [{ kind: 'player', id: player.id }]);
    return undefined;
  }
  offer.fee = fee;
  completeTransfer(state, buyer, player, fee, {
    wage: Math.max(player.contract.wage, fairWage(overall(player), buyer.reputation)), years: clamp(35 - ageOn(player.birthDate, state.date), 1, 4), role,
  });
  offer.status = 'completed';
  pushInbox(state, 'transfer', 'playerSold', { club: buyer.name, player: playerName(state, player.id), fee }, [{ kind: 'player', id: player.id }]);
  return undefined;
}

// ------------------------------------------------------------------ the AI

/** Weekly in a window: AI clubs may bid for the user's players, more often for listed ones. Not a blocking decision. */
export function aiBidsForUser(state: GameState, rng: Rng): void {
  const club = userClubOf(state);
  if (!club || !state.transfers.window || weekday(state.date) !== 2) return;
  if (state.transfers.offers.some((o) => o.toClubId === club.id && o.status === 'pending')) return;
  const listed = state.transfers.listed ?? {};
  const buyers = Object.values(state.clubs).filter((c) => c.id !== club.id && c.finances.transferBudget > 0);
  for (const player of rng.shuffle(squadOf(state, club))) {
    const isListed = listed[player.id] !== undefined;
    const role = player.contract?.role ?? 'backup';
    if (!rng.chance((isListed ? 0.35 : 0.035) * (role === 'star' ? 0.6 : 1))) continue;
    const mine = overall(player);
    const value = Math.max(marketValue(player, state.date), 10_000);
    const fits = buyers.filter((c) => Math.abs(clubLevel(c) - mine) <= 5 && c.finances.transferBudget >= value * 0.9 && c.squadIds.length < 28);
    if (fits.length === 0) continue;
    const buyer = rng.pick(fits);
    const askingNow = isListed ? listed[player.id]! : askingPrice(state, player);
    const fee = roundMoney(Math.min(buyer.finances.transferBudget, isListed ? askingNow * rng.float(0.85, 1.02) : value * rng.float(0.9, 1.25)));
    const limit = roundMoney(Math.min(buyer.finances.transferBudget, Math.max(fee, value * rng.float(1.1, 1.45))));
    const offer: TransferOffer = {
      id: nextId(state, 'o'), playerId: player.id, fromClubId: buyer.id, toClubId: club.id, fee, installments: 1, limit,
      status: 'pending', createdDate: state.date, expiresDate: state.date + OFFER_DAYS, round: 1,
    };
    state.transfers.offers.push(offer);
    const id = pushInbox(state, 'transfer', 'bidReceived', { club: buyer.name, player: playerName(state, player.id), fee }, [
      { kind: 'offer', id: offer.id }, { kind: 'player', id: player.id }, { kind: 'club', id: buyer.id },
    ]);
    const item = state.inbox.find((m) => m.id === id);
    // It does not stop Continue: the bid waits a week for an answer, then lapses.
    if (item) {
      item.actions = [
        { label: { key: 'transfer.action.accept' }, command: { type: 'respondToOffer', offerId: offer.id, response: 'accept' } },
        { label: { key: 'transfer.action.reject' }, command: { type: 'respondToOffer', offerId: offer.id, response: 'reject' } },
      ];
    }
    return;
  }
}

/** Offers past their date lapse; an unanswered bid for the user's player is withdrawn. */
export function expireOffers(state: GameState): void {
  for (const o of state.transfers.offers) {
    if (o.expiresDate >= state.date || !openStatuses.has(o.status) || o.preContract) continue;
    o.status = o.toClubId === state.manager.clubId ? 'rejected' : 'withdrawn';
    for (const m of state.inbox) if (m.refs?.some((r) => r.kind === 'offer' && r.id === o.id)) m.read = true;
  }
  const window = state.transfers.window;
  if (!window) for (const o of state.transfers.offers) if (!o.preContract && openStatuses.has(o.status)) o.status = 'withdrawn';
  state.transfers.offers = state.transfers.offers.filter((o) => o.createdDate >= state.date - 200 || (o.preContract && o.status === 'accepted'));
}

/** Deadline day: the window's biggest deals in the user's country. */
export function deadlineDigest(state: GameState, since: number): void {
  const club = userClubOf(state);
  if (!club) return;
  const deals = state.transfers.history
    .filter((t) => t.date >= since && t.fee > 0 && state.clubs[t.toClubId]?.nationId === club.nationId)
    .sort((a, b) => b.fee - a.fee).slice(0, 5);
  if (deals.length === 0) return;
  const lines = deals.map((t) => `${playerName(state, t.playerId)} → ${state.clubs[t.toClubId]?.shortName ?? '?'}`).join(', ');
  pushInbox(state, 'transfer', 'deadlineDigest', { count: deals.length, deals: lines, top: deals[0]!.fee });
}

// ------------------------------------------------------------------ scouting

/** Days a scout needs for a report: 10 for a poor one, 4 for the best. */
export const scoutDays = (ability: number): number => Math.round(clamp(11 - ability / 3, 4, 10));

/** Sends one of the user's scouts to watch a player. */
export function scoutPlayer(state: GameState, staffId: Id, playerId: Id): Fail | undefined {
  const club = userClubOf(state);
  const scout = club?.staff.find((s) => s.id === staffId && s.role === 'scout');
  if (!club || !scout) return { key: 'transfer.noScout' };
  if (!state.players[playerId] || state.players[playerId].contract?.clubId === club.id) return { key: 'notFound' };
  const ready = state.date + scoutDays(scout.ability);
  scout.assignment = { kind: 'player', targetId: playerId, until: ready };
  (state.transfers.scouted ??= {})[playerId] = ready;
  return undefined;
}

/** A finished report narrows the staff's estimate, see `staffReport` in worker/queries. */
export const isScouted = (state: GameState, playerId: Id): boolean => (state.transfers.scouted?.[playerId] ?? Infinity) <= state.date;

export function scoutReports(state: GameState): void {
  const club = userClubOf(state);
  for (const scout of club?.staff ?? []) {
    const a = scout.assignment;
    if (!a || a.until !== state.date || a.kind !== 'player') continue;
    delete scout.assignment;
    if (state.players[a.targetId]) {
      pushInbox(state, 'scouting', 'scoutReport', { scout: scout.name, player: playerName(state, a.targetId) }, [{ kind: 'player', id: a.targetId }]);
    }
  }
}
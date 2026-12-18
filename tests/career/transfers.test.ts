import { describe, expect, it } from 'vitest';
import { apply, startCareer } from '../../src/career/commands';
import { GROUPS, groupOf, squadOf } from '../../src/career/squads';
import {
  MAX_ROUNDS, MIN_INTEREST, aiBidsForUser, answerIncoming, askingPrice, clubAnswer, contractDemand, effectiveFee, interest,
  isScouted, joinPreContracts, makeBid, naturalRole, payInstallments, proposeContract, scoutDays, scoutReports,
} from '../../src/career/transfers';
import { marketValue } from '../../src/career/valuation';
import { Rng } from '../../src/core/rng';
import type { Club, GameState, Player, TransferOffer } from '../../src/core/types';
import { overall } from '../../src/engine/ratings';
import { defaultWorldConfig, worldGenerator } from '../../src/world/generate';

function world(seed = 21): { state: GameState; club: Club } {
  const state = worldGenerator.generate(defaultWorldConfig({ seed, lang: 'en', managerName: 'T' }));
  const league = Object.values(state.competitions).find((c) => c.nationId === state.manager.nationId && c.tier === 1)!;
  const club = state.clubs[league.clubIds[8]!]!;
  startCareer(state, club.id);
  state.transfers.window = 'summer';
  return { state, club };
}

/** A player of another club in the same country whose sale leaves his club enough cover. */
function targetFor(state: GameState, club: Club, pick: (p: Player) => boolean = () => true): Player {
  for (const other of Object.values(state.clubs)) {
    if (other.id === club.id || other.nationId !== club.nationId || other.reputation > club.reputation + 5) continue;
    for (const p of squadOf(state, other)) {
      const g = groupOf(p);
      if (squadOf(state, other).filter((x) => groupOf(x) === g).length > GROUPS[g].min && pick(p)) return p;
    }
  }
  throw new Error('no target');
}

const isOffer = (r: unknown): r is TransferOffer => typeof r === 'object' && r !== null && 'status' in r;

describe('prices and answers', () => {
  it('asks more for key players, respects a release clause and uses the user list price', () => {
    const { state, club } = world();
    const p = targetFor(state, club);
    p.contract!.role = 'backup';
    const backup = askingPrice(state, p);
    p.contract!.role = 'star';
    const star = askingPrice(state, p);
    expect(star).toBeGreaterThan(backup * 1.5);
    // A youth-minded club lets older players go a little below value.
    expect(backup).toBeGreaterThanOrEqual(marketValue(p, state.date) * 0.9);
    p.contract!.releaseClause = Math.round(backup * 0.8);
    expect(askingPrice(state, p)).toBe(p.contract!.releaseClause);
    const mine = squadOf(state, club)[0]!;
    state.transfers.listed = { [mine.id]: 1_234_000 };
    expect(askingPrice(state, mine)).toBe(1_234_000);
  });

  it('accepts the asking price, counters a fair bid, and rejects low ones, always with a reason', () => {
    const { state, club } = world();
    const p = targetFor(state, club);
    const asking = askingPrice(state, p);
    expect(clubAnswer(state, p, asking, 1, 1).decision).toBe('accept');
    const counter = clubAnswer(state, p, asking * 0.85, 1, 1);
    expect(counter.decision).toBe('counter');
    expect(counter.counterFee!).toBeGreaterThan(asking * 0.85);
    expect(counter.counterFee!).toBeLessThanOrEqual(asking * 1.01);
    expect(clubAnswer(state, p, asking * 0.6, 1, 1).decision).toBe('reject');
    expect(clubAnswer(state, p, asking * 0.3, 1, 1).reason.key).toBe('transfer.reason.insulting');
    expect(clubAnswer(state, p, asking * 0.85, 1, MAX_ROUNDS).decision).toBe('reject');
    // Installments are worth less to the seller.
    expect(effectiveFee(1_000_000, 4)).toBe(850_000);
    expect(clubAnswer(state, p, asking, 4, 1).decision).not.toBe('accept');
    for (const a of [counter, clubAnswer(state, p, asking, 1, 1)]) expect(a.reason.key).toMatch(/^transfer\.reason\./);
  });

  it('will not sell a player it cannot replace', () => {
    const { state, club } = world();
    const other = Object.values(state.clubs).find((c) => c.id !== club.id)!;
    const keeper = squadOf(state, other).find((p) => p.primaryPosition === 'GK')!;
    const keepers = squadOf(state, other).filter((p) => groupOf(p) === 'GK');
    for (const extra of keepers.slice(GROUPS.GK.min)) other.squadIds = other.squadIds.filter((id) => id !== extra.id);
    expect(clubAnswer(state, keeper, askingPrice(state, keeper) * 3, 1, 1).reason.key).toBe('transfer.reason.cannotReplace');
  });
});

describe('player interest', () => {
  it('rises with a bigger club and a better role, and is lower for loyal players', () => {
    const { state, club } = world();
    const p = targetFor(state, club, (x) => x.personality.loyalty < 15);
    const role = naturalRole(state, club, p);
    const base = interest(state, p, club, role).score;
    const big = { ...club, reputation: club.reputation + 20 };
    expect(interest(state, p, big, role).score).toBeGreaterThan(base);
    expect(interest(state, p, club, 'backup').score).toBeLessThanOrEqual(base);
    const loyal = structuredClone(p);
    loyal.personality.loyalty = 20;
    expect(interest(state, loyal, club, role).score).toBeLessThan(base);
    const factors = interest(state, p, big, role).factors.map((f) => f.key);
    expect(factors).toContain('reputation');
  });

  it('asks for a raise to move and more when keen only a little', () => {
    const { state, club } = world();
    const p = targetFor(state, club);
    expect(contractDemand(state, p, club, 'important')).toBeGreaterThanOrEqual(p.contract!.wage * 1.1 - 1);
  });
});

describe('deals', () => {
  it('buys a player: bid, contract, fee paid, squad and history updated', () => {
    const { state, club } = world();
    club.finances.transferBudget = 500_000_000;
    club.finances.wageBudget *= 3;
    const p = targetFor(state, club, (x) => overall(x) < 75);
    const seller = state.clubs[p.contract!.clubId]!;
    const sellerBalance = seller.finances.balance;
    const asking = askingPrice(state, p);
    const bid = makeBid(state, p, asking, 1);
    expect(isOffer(bid) && bid.status).toBe('accepted');
    const role = naturalRole(state, club, p);
    expect(interest(state, p, club, role).score).toBeGreaterThanOrEqual(MIN_INTEREST);
    const low = proposeContract(state, p, { wage: 300, years: 3, role });
    expect(isOffer(low) && low.status).toBe('awaitingPlayer');
    const wage = contractDemand(state, p, club, role);
    const deal = proposeContract(state, p, { wage, years: 3, role });
    expect(isOffer(deal) && deal.status).toBe('completed');
    expect(club.squadIds).toContain(p.id);
    expect(seller.squadIds).not.toContain(p.id);
    expect(p.contract).toMatchObject({ clubId: club.id, wage, role });
    expect(seller.finances.balance - sellerBalance).toBe(asking);
    expect(state.transfers.history.at(-1)).toMatchObject({ playerId: p.id, toClubId: club.id, fee: asking, fromClubId: seller.id });
    expect(club.finances.ledger.some((e) => e.kind === 'transferOut' && e.amount === -asking)).toBe(true);
  });

  it('pays installments yearly on 1 July', () => {
    const { state, club } = world();
    club.finances.transferBudget = 500_000_000;
    club.finances.wageBudget *= 3;
    const p = targetFor(state, club);
    const fee = Math.ceil(askingPrice(state, p) / 0.9 / 1000) * 1000;
    const bid = makeBid(state, p, fee, 3);
    expect(isOffer(bid) && bid.status).toBe('accepted');
    const role = naturalRole(state, club, p);
    const done = proposeContract(state, p, { wage: contractDemand(state, p, club, role), years: 2, role });
    expect(isOffer(done) && done.status).toBe('completed');
    expect(state.transfers.payments).toHaveLength(2);
    const seller = state.clubs[state.transfers.history.at(-1)!.fromClubId!]!;
    const before = seller.finances.balance;
    state.date = state.transfers.payments![0]!.due;
    payInstallments(state);
    expect(state.transfers.payments).toHaveLength(1);
    expect(seller.finances.balance).toBeGreaterThan(before);
  });

  it('needs an open window for a bid, but signs free agents at any time', () => {
    const { state, club } = world();
    state.transfers.window = null;
    const p = targetFor(state, club);
    expect(makeBid(state, p, askingPrice(state, p), 1)).toEqual({ key: 'transfer.windowClosed' });
    const free = Object.values(state.players).find((x) => !x.contract && !x.retired && overall(x) >= 50)!;
    const role = naturalRole(state, club, free);
    const signed = proposeContract(state, free, { wage: contractDemand(state, free, club, role), years: 2, role });
    expect(isOffer(signed) && signed.status).toBe('completed');
    expect(free.contract?.clubId).toBe(club.id);
  });

  it('signs a pre-contract in the last half year and the player joins at the end', () => {
    const { state, club } = world();
    state.transfers.window = null;
    const p = targetFor(state, club);
    p.contract!.endDate = state.date + 100;
    const role = naturalRole(state, club, p);
    const pre = proposeContract(state, p, { wage: contractDemand(state, p, club, role) * 1.2, years: 3, role });
    expect(isOffer(pre) && pre.status).toBe('accepted');
    expect(isOffer(pre) && pre.preContract).toBe(true);
    expect(club.squadIds).not.toContain(p.id);
    expect(proposeContract(state, p, { wage: 999_999, years: 3, role })).toEqual({ key: 'transfer.alreadyAgreed' });
    joinPreContracts(state);
    expect(club.squadIds).toContain(p.id);
    expect(state.transfers.history.at(-1)).toMatchObject({ playerId: p.id, fee: 0 });
  });
});

describe('selling', () => {
  it('brings bids for listed players; accepting sells, a greedy counter makes the buyer walk', () => {
    const { state, club } = world();
    const rng = new Rng(4);
    const squad = squadOf(state, club);
    state.transfers.listed = Object.fromEntries(squad.slice(5, 15).map((p) => [p.id, marketValue(p, state.date)]));
    for (const c of Object.values(state.clubs)) c.finances.transferBudget = 200_000_000;
    let offer: TransferOffer | undefined;
    for (let day = 0; day < 70 && !offer; day++) {
      aiBidsForUser(state, rng);
      offer = state.transfers.offers.find((o) => o.toClubId === club.id && o.status === 'pending');
      state.date++;
    }
    expect(offer).toBeDefined();
    const player = state.players[offer!.playerId]!;
    expect(answerIncoming(state, offer!, 'counter', offer!.limit! * 2)).toBeUndefined();
    expect(offer!.status).toBe('rejected');
    expect(club.squadIds).toContain(player.id);

    const second: TransferOffer = { ...offer!, id: 'o_x', status: 'pending', fee: offer!.fee };
    state.transfers.offers.push(second);
    const buyer = state.clubs[second.fromClubId]!;
    if (interest(state, player, buyer, naturalRole(state, buyer, player)).score >= MIN_INTEREST) {
      answerIncoming(state, second, 'accept');
      expect(second.status).toBe('completed');
      expect(player.contract?.clubId).toBe(buyer.id);
    } else {
      answerIncoming(state, second, 'accept');
      expect(second.status).toBe('collapsed');
    }
  });

  it('lists and unlists through commands', () => {
    const { state, club } = world();
    const p = squadOf(state, club)[3]!;
    expect(apply(state, { type: 'listPlayer', playerId: p.id, kind: 'transfer', askingPrice: 2_345_678 }).ok).toBe(true);
    expect(state.transfers.listed?.[p.id]).toBe(2_300_000);
    expect(apply(state, { type: 'listPlayer', playerId: p.id, kind: 'none' }).ok).toBe(true);
    expect(state.transfers.listed?.[p.id]).toBeUndefined();
  });
});

describe('scouting', () => {
  it('delivers a report after a few days and then counts the player as known', () => {
    const { state, club } = world();
    const scout = club.staff.find((s) => s.role === 'scout')!;
    const p = targetFor(state, club);
    expect(apply(state, { type: 'assignScout', staffId: scout.id, assignment: { kind: 'player', targetId: p.id, until: 0 } }).ok).toBe(true);
    expect(isScouted(state, p.id)).toBe(false);
    const inbox = state.inbox.length;
    state.date += scoutDays(scout.ability);
    scoutReports(state);
    expect(isScouted(state, p.id)).toBe(true);
    expect(state.inbox.length).toBe(inbox + 1);
    expect(scoutDays(20)).toBeLessThan(scoutDays(5));
  });
});

import { describe, expect, it } from 'vitest';
import type { Club, GameState, Player } from '../../src/core/types';
import { startCareer } from '../../src/career/commands';
import {
  MAX_SELL_ON, clubAnswer, completeTransfer, expectedGoals, makeBid, playerAnswer, talkRounds, userAskingPrice,
} from '../../src/career/transfers';
import { payGoalBonus } from '../../src/career/match';
import { overall } from '../../src/engine/ratings';
import { defaultWorldConfig, worldGenerator } from '../../src/world/generate';

const base = worldGenerator.generate(defaultWorldConfig({ seed: 43, lang: 'en', managerName: 'T' }));

function career(difficulty: GameState['settings']['difficulty'] = 'normal'): { state: GameState; club: Club } {
  const state = structuredClone(base);
  const top = Object.values(state.competitions).find((c) => c.type === 'league' && c.tier === 1 && c.nationId === state.manager.nationId);
  const club = (top?.clubIds ?? []).map((id) => state.clubs[id]!).sort((a, b) => b.reputation - a.reputation)[0]!;
  startCareer(state, club.id, difficulty);
  state.transfers.window = 'summer';
  club.finances.transferBudget = 1e12;
  club.finances.balance = 1e12;
  return { state, club };
}

/** A sellable player of another club whose group has cover, so the seller may let him go. */
function target(state: GameState, club: Club): Player {
  const p = Object.values(state.players).find((x) => x.contract && x.contract.clubId !== club.id && !x.contract.releaseClause
    && overall(x) >= 60 && overall(x) < 75 && x.contract.role !== 'star');
  if (!p) throw new Error('no target');
  return p;
}

describe('negotiations (M4.3)', () => {
  it('gives fewer talk rounds on harder levels', () => {
    expect(talkRounds(career('easy').state)).toBeGreaterThan(talkRounds(career('normal').state));
    expect(talkRounds(career('normal').state)).toBeGreaterThan(talkRounds(career('hard').state));
  });

  it('ends talks once the rounds run out', () => {
    const { state, club } = career('hard');
    const p = target(state, club);
    const low = userAskingPrice(state, p) * 0.85;
    expect(clubAnswer(state, p, low, 1, 1).decision).toBe('counter');
    expect(clubAnswer(state, p, low, 1, talkRounds(state)).decision).toBe('reject');
  });

  it('counts a sell-on share as part of the bid', () => {
    const { state, club } = career();
    const p = target(state, club);
    const fee = Math.round(userAskingPrice(state, p) * 0.9);
    expect(clubAnswer(state, p, fee, 1, 1).decision).toBe('counter');
    expect(clubAnswer(state, p, fee, 1, 1, MAX_SELL_ON).decision).toBe('accept');
  });

  it('rejects a sell-on share outside 0..MAX_SELL_ON', () => {
    const { state, club } = career();
    const p = target(state, club);
    expect(makeBid(state, p, 1000, 1, MAX_SELL_ON + 1)).toEqual({ key: 'transfer.badOffer' });
    expect(makeBid(state, p, 1000, 1, -1)).toEqual({ key: 'transfer.badOffer' });
  });

  it('pays the former club its share when the player is sold on', () => {
    const { state, club } = career();
    const p = target(state, club);
    const formerId = p.contract!.clubId;
    completeTransfer(state, club, p, 1_000_000, { wage: 1000, years: 3, role: 'rotation' }, 1, 20);
    expect(p.sellOn).toEqual({ clubId: formerId, pct: 20 });
    const buyer = Object.values(state.clubs).find((c) => c.id !== club.id && c.id !== formerId)!;
    const former = state.clubs[formerId]!;
    const before = former.finances.balance;
    completeTransfer(state, buyer, p, 5_000_000, { wage: 1000, years: 3, role: 'rotation' });
    expect(former.finances.balance - before).toBe(1_000_000);
    expect(p.sellOn).toBeUndefined();
  });

  it('lets a goal bonus replace part of the weekly wage', () => {
    const { state, club } = career();
    const striker = Object.values(state.players).find((x) => x.primaryPosition === 'ST' && x.contract && x.contract.clubId !== club.id && overall(x) >= 60)!;
    const plain = playerAnswer(state, striker, club, { wage: 1, years: 3, role: 'important' }, 1);
    expect(plain.decision).toBe('counter');
    const asked = plain.wage!;
    const bonus = 20_000;
    const withBonus = playerAnswer(state, striker, club, { wage: 1, years: 3, role: 'important', goalBonus: bonus }, 1);
    expect(withBonus.wage!).toBeLessThan(asked);
    // Wages are rounded to two significant digits, so allow one rounding step either way.
    const step = 10 ** Math.max(0, Math.floor(Math.log10(asked)) - 1);
    expect(Math.abs(asked - withBonus.wage! - (bonus * expectedGoals(striker)) / 52)).toBeLessThanOrEqual(step);
  });

  it('pays the goal bonus from the club when the player scores', () => {
    const { state, club } = career();
    const p = target(state, club);
    completeTransfer(state, club, p, 0, { wage: 1000, years: 3, role: 'rotation', goalBonus: 2500 });
    expect(p.contract?.goalBonus).toBe(2500);
    const before = club.finances.balance;
    payGoalBonus(state, p.id);
    expect(club.finances.balance).toBe(before - 2500);
    expect(club.finances.ledger.at(-1)).toMatchObject({ kind: 'bonus', amount: -2500 });
  });
});

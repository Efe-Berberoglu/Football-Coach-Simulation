import { describe, expect, it } from 'vitest';
import { Rng } from '../../src/core/rng';
import type { Club, GameState, Player } from '../../src/core/types';
import { startCareer } from '../../src/career/commands';
import { DIFFICULTY, STAR_OVERALL } from '../../src/career/difficulty';
import { aiSummerMarket } from '../../src/career/squads';
import { askingPrice, contractDemand, interest, statureShortfall, userAskingPrice } from '../../src/career/transfers';
import { overall } from '../../src/engine/ratings';
import { defaultWorldConfig, worldGenerator } from '../../src/world/generate';

const base = worldGenerator.generate(defaultWorldConfig({ seed: 41, lang: 'en', managerName: 'T' }));
const clone = (): GameState => structuredClone(base);

/** A career at the lowest-reputation club of the first nation's top league. */
function career(difficulty: GameState['settings']['difficulty']): { state: GameState; club: Club } {
  const state = clone();
  const top = Object.values(state.competitions).find((c) => c.type === 'league' && c.tier === 1 && c.nationId === state.manager.nationId);
  const clubs = (top?.clubIds ?? []).map((id) => state.clubs[id]!).sort((a, b) => a.reputation - b.reputation);
  const club = clubs[0]!;
  startCareer(state, club.id, difficulty);
  return { state, club };
}

function aiPlayer(state: GameState, club: Club, test: (p: Player) => boolean): Player {
  const p = Object.values(state.players).find((x) => x.contract && x.contract.clubId !== club.id && !x.contract.releaseClause && test(x));
  if (!p) throw new Error('no player found');
  return p;
}

describe('difficulty (M4.2)', () => {
  it('stores the level chosen with the club', () => {
    expect(career('hard').state.settings.difficulty).toBe('hard');
    expect(career('easy').state.settings.difficulty).toBe('easy');
  });

  it('scales what AI clubs ask the user, but not the base price', () => {
    const levels = (['easy', 'normal', 'hard'] as const).map((d) => {
      const { state, club } = career(d);
      const p = aiPlayer(state, club, (x) => overall(x) >= 65);
      return { asking: userAskingPrice(state, p), base: askingPrice(state, p) };
    });
    const [easy, normal, hard] = levels;
    expect(easy!.base).toBe(normal!.base);
    expect(hard!.base).toBe(normal!.base);
    expect(easy!.asking).toBeLessThan(normal!.asking);
    expect(hard!.asking).toBeGreaterThan(normal!.asking);
    expect(hard!.asking / normal!.asking).toBeCloseTo(DIFFICULTY.hard.price, 1);
  });

  it('scales the wage players ask the user for', () => {
    const demand = (d: 'easy' | 'hard') => {
      const { state, club } = career(d);
      return contractDemand(state, aiPlayer(state, club, (x) => overall(x) >= 60), club, 'important');
    };
    expect(demand('hard')).toBeGreaterThan(demand('easy'));
  });

  it('makes stars refuse clubs far below their level, sooner on hard', () => {
    const shortfall = (d: 'easy' | 'normal' | 'hard', gap: number) => {
      const { state, club } = career(d);
      const star = aiPlayer(state, club, (x) => overall(x) >= STAR_OVERALL);
      star.reputation = club.reputation + gap;
      return { value: statureShortfall(state, star, club), score: interest(state, star, club, 'star').score };
    };
    // 15 points above the club: fine on easy (gap 22), refused on normal (gap 12) and hard (gap 6).
    expect(shortfall('easy', 15).value).toBe(0);
    expect(shortfall('normal', 15).value).toBeGreaterThan(0);
    expect(shortfall('hard', 15).value).toBeGreaterThan(shortfall('normal', 15).value);
    expect(shortfall('hard', 15).score).toBeLessThan(shortfall('easy', 15).score);
    // Close to the club's level, nobody minds.
    expect(shortfall('hard', 5).value).toBe(0);
  });

  it('ignores stature for players below star level and for AI clubs', () => {
    const { state, club } = career('hard');
    const ordinary = aiPlayer(state, club, (x) => overall(x) < STAR_OVERALL - 5);
    ordinary.reputation = club.reputation + 40;
    expect(statureShortfall(state, ordinary, club)).toBe(0);
    const star = aiPlayer(state, club, (x) => overall(x) >= STAR_OVERALL);
    const other = Object.values(state.clubs).find((c) => c.id !== club.id && c.reputation < club.reputation)!;
    star.reputation = other.reputation + 40;
    expect(statureShortfall(state, star, other)).toBe(0);
  });

  it('lets AI clubs sign more on hard (same seed)', () => {
    const moves = (d: 'normal' | 'hard') => {
      const { state } = career(d);
      const before = new Map(Object.values(state.players).map((p) => [p.id, p.contract?.clubId]));
      aiSummerMarket(state, new Rng(9));
      return Object.values(state.players).filter((p) => before.has(p.id) && before.get(p.id) !== p.contract?.clubId).length;
    };
    expect(moves('hard')).toBeGreaterThan(moves('normal'));
  });
});

/**
 * Squad building between seasons: needs per position group, signings, releases and
 * squad roles. The market here is a simple summer round; M2.3 replaces it with real
 * negotiations, but the squad limits below stay valid.
 */

import { expectedRevenue, WAGE_SHARE_CAP, wageBill } from './finance';
import { ageOn, fromYMD, seasonEnd, seasonOf } from '../core/calendar';
import type { Rng } from '../core/rng';
import type { Club, Contract, GameState, Id, Player, Position } from '../core/types';
import { overall } from '../engine/ratings';
import { nextId, resolveNameStyle } from '../world/generate';
import { ageAbility, createPlayer, curveOf, headroom } from '../world/players';
import { difficultyOf } from './difficulty';
import { playerName, pushInbox } from './inbox';
import { fairWage, marketValue, roundMoney } from './valuation';

export type Group = 'GK' | 'CB' | 'LB' | 'RB' | 'MID' | 'AM' | 'ST';

const GROUP_OF: Readonly<Record<Position, Group>> = {
  GK: 'GK', CB: 'CB', LB: 'LB', LWB: 'LB', RB: 'RB', RWB: 'RB', DM: 'MID', CM: 'MID',
  AM: 'AM', LM: 'AM', RM: 'AM', LW: 'AM', RW: 'AM', ST: 'ST',
};
/** Wanted squad size, starters and legal minimum per group. Wanted adds up to 25. */
export const GROUPS: Readonly<Record<Group, { want: number; start: number; min: number; positions: readonly Position[] }>> = {
  GK: { want: 3, start: 1, min: 2, positions: ['GK'] },
  CB: { want: 5, start: 2, min: 4, positions: ['CB'] },
  LB: { want: 2, start: 1, min: 1, positions: ['LB'] },
  RB: { want: 2, start: 1, min: 1, positions: ['RB'] },
  MID: { want: 6, start: 3, min: 4, positions: ['DM', 'CM', 'CM'] },
  AM: { want: 4, start: 2, min: 2, positions: ['AM', 'LW', 'RW', 'LM', 'RM'] },
  ST: { want: 3, start: 1, min: 2, positions: ['ST'] },
};
const GROUP_IDS = Object.keys(GROUPS) as Group[];
export const MIN_SQUAD = 23;
export const MAX_SQUAD = 28;

export const groupOf = (p: Player): Group => GROUP_OF[p.primaryPosition];

/** Average overall of the best eleven this club can expect, from its reputation. */
export const clubLevel = (club: Club): number => 45 + 0.38 * club.reputation;

export function squadOf(state: GameState, club: Club): Player[] {
  return club.squadIds.map((id) => state.players[id]).filter((p): p is Player => p !== undefined);
}

export function contractYears(age: number, rng: Rng): number {
  if (age >= 33) return 1;
  if (age >= 31) return rng.int(1, 2);
  return rng.int(2, 5);
}

/** 1 when the wage bill is within the cap, lower the further it is over (at least 0.5). */
export function affordability(state: GameState, club: Club): number {
  const cap = (WAGE_SHARE_CAP * expectedRevenue(state, club).total) / 52;
  const bill = wageBill(state, club).players;
  return bill <= cap ? 1 : Math.max(0.5, (cap / bill) ** 1.5);
}

/** New contract from the start of the season that `state.date` leads into. */
export function makeContract(state: GameState, club: Club, player: Player, years: number): Contract {
  const start = Math.max(state.date, player.contract?.startDate ?? state.date);
  const season = seasonOf(state.date + 1);
  const fair = fairWage(overall(player), club.reputation);
  // AI clubs over their wage cap offer less, so wage bills drift back within what they earn.
  const wage = club.id === state.manager.clubId ? fair : Math.round(fair * affordability(state, club));
  return {
    clubId: club.id, wage, startDate: start,
    endDate: seasonEnd(season + years - 1), role: player.contract?.role ?? 'rotation',
  };
}

/** Takes a player off his club's books. He becomes a free agent unless signed right after. */
export function leaveClub(state: GameState, player: Player): void {
  const club = player.contract && state.clubs[player.contract.clubId];
  if (club) {
    club.squadIds = club.squadIds.filter((id) => id !== player.id);
    club.youthIds = club.youthIds.filter((id) => id !== player.id);
  }
  delete player.contract;
  delete player.youth;
  player.value = 0;
}

export function signPlayer(state: GameState, club: Club, player: Player, fee: number, rng: Rng): void {
  const seller = player.contract && state.clubs[player.contract.clubId];
  const value = marketValue(player, state.date);
  leaveClub(state, player);
  if (seller && fee > 0) {
    seller.finances.balance += fee;
    seller.finances.transferBudget += Math.round(fee * 0.7);
    club.finances.balance -= fee;
    club.finances.transferBudget = Math.max(0, club.finances.transferBudget - fee);
  }
  player.contract = makeContract(state, club, player, contractYears(ageOn(player.birthDate, state.date), rng));
  player.value = marketValue(player, state.date);
  club.squadIds.push(player.id);
  state.transfers.history.push({
    date: state.date, playerId: player.id, toClubId: club.id, fee, loan: false, value, ...(seller ? { fromClubId: seller.id } : {}),
  });
}

/** Roles follow the pecking order: 3 stars, 8 important, 7 rotation, the rest backups. */
export function assignRoles(state: GameState, club: Club): void {
  const ranked = squadOf(state, club).map((p) => ({ p, o: overall(p) })).sort((a, b) => b.o - a.o || (a.p.id < b.p.id ? -1 : 1));
  const level = clubLevel(club);
  ranked.forEach(({ p }, i) => {
    if (!p.contract) return;
    const young = ageOn(p.birthDate, state.date) <= 20 && p.potential >= level + 1;
    p.contract.role = i < 3 ? 'star' : i < 11 ? 'important' : young ? 'prospect' : i < 18 ? 'rotation' : 'backup';
  });
}

interface Need {
  group: Group;
  /** Higher = more urgent. */
  urgency: number;
  /** Looking for a starter rather than cover. */
  starter: boolean;
  /** Rating the newcomer has to beat. */
  floor: number;
}

/** With sharp, AI clubs also act on smaller gaps in their starting eleven (hard difficulty). */
function biggestNeed(state: GameState, club: Club, excluded: ReadonlySet<Group>, sharp = false): Need | undefined {
  const level = clubLevel(club);
  const squad = squadOf(state, club);
  let best: Need | undefined;
  for (const group of GROUP_IDS) {
    if (excluded.has(group)) continue;
    const { want, start } = GROUPS[group];
    const ratings = squad.filter((p) => groupOf(p) === group).map((p) => overall(p)).sort((a, b) => b - a);
    const starters = ratings.slice(0, start);
    const weakest = starters.length < start ? level - 14 : (starters.at(-1) ?? 0);
    const quality = Math.max(0, level + 0.5 - weakest);
    const missing = Math.max(0, want - ratings.length);
    const urgency = missing * 5 + quality;
    if (urgency >= (sharp ? 2 : 3) && (!best || urgency > best.urgency)) {
      best = { group, urgency, starter: quality >= 3, floor: quality >= 3 ? weakest + 2 : level - 13 };
    }
  }
  return best;
}

/**
 * One round of AI business (summer, or a smaller winter one). Clubs act from the strongest down, so a sale leaves the
 * seller time to find a replacement. The user's players are never sold behind their back.
 */
export function aiSummerMarket(state: GameState, rng: Rng, winter = false): void {
  const userClubId = state.manager.clubId;
  const diff = difficultyOf(state);
  const clubs = Object.values(state.clubs).sort((a, b) => b.reputation - a.reputation || (a.id < b.id ? -1 : 1));
  const sold = new Map<Id, number>();
  const moved = new Set<Id>();
  const pool = new Map<Group, { p: Player; o: number; age: number }[]>(GROUP_IDS.map((g) => [g, []]));
  for (const p of Object.values(state.players)) {
    if (p.youth || p.retired || (userClubId && p.contract?.clubId === userClubId)) continue;
    pool.get(groupOf(p))?.push({ p, o: overall(p), age: ageOn(p.birthDate, state.date) });
  }

  for (const club of clubs) {
    if (club.id === userClubId) continue;
    const level = clubLevel(club);
    const done = new Set<Group>();
    const limit = winter ? rng.int(0, 1) : 2 + rng.int(0, 2) + diff.aiExtraSignings;
    for (let i = 0, signed = 0; i < 8 && signed < limit && club.squadIds.length < MAX_SQUAD; i++) {
      const need = biggestNeed(state, club, done, diff.aiNoise < 1);
      if (!need) break;
      const budget = club.finances.transferBudget;
      let pick: { p: Player; fee: number } | undefined;
      let bestScore = -Infinity;
      for (const { p, o, age } of pool.get(need.group) ?? []) {
        if (o < need.floor || o > level + 6 || moved.has(p.id) || age > (need.starter ? 30 : 32)) continue;
        const seller = p.contract && state.clubs[p.contract.clubId];
        if (seller && (seller.id === club.id || seller.reputation > club.reputation - 2 || (sold.get(seller.id) ?? 0) >= 3)) continue;
        // The cached value can be stale here (contracts were just renewed), so price it afresh.
        const fee = seller ? roundMoney(marketValue(p, state.date) * rng.float(1.05, 1.4)) : 0;
        if (fee > budget) continue;
        const growth = age < 24 ? (p.potential - o) * 0.25 : 0;
        const wanted = need.starter ? o : -Math.abs(o - (level - 7));
        const score = wanted + growth - (fee / Math.max(1, budget)) * 3 + rng.float(0, diff.aiNoise);
        if (score > bestScore) { bestScore = score; pick = { p, fee }; }
      }
      if (!pick) { done.add(need.group); continue; }
      const sellerId = pick.p.contract?.clubId;
      if (sellerId) sold.set(sellerId, (sold.get(sellerId) ?? 0) + 1);
      moved.add(pick.p.id);
      signPlayer(state, club, pick.p, pick.fee, rng);
      signed++;
    }
  }
}

/** Creates a player from the lower leagues when nobody suitable is available. */
function newcomer(state: GameState, club: Club, position: Position, rng: Rng): Player {
  const nation = state.nations[club.nationId];
  if (!nation) throw new Error(`Unknown nation ${club.nationId}`);
  const id = nextId(state, 'p');
  const age = rng.int(19, 25);
  const peak = clubLevel(club) - 5 + rng.normal(0, 4);
  const season = seasonOf(state.date + 1);
  const player = createPlayer({
    id, nationId: nation.id, style: resolveNameStyle(nation.namePool), date: state.date, position,
    birthDate: rng.int(fromYMD(season - age - 1, 7, 2), fromYMD(season - age, 7, 1)),
    ability: ageAbility(peak, age, position, curveOf(id)), potential: peak + headroom(age, position, curveOf(id)),
  }, rng);
  state.players[id] = player;
  return player;
}

/** Brings every club to a legal squad: free agents first, then newcomers; trims surplus. */
export function completeSquads(state: GameState, rng: Rng): void {
  const free = new Map<Group, Player[]>(GROUP_IDS.map((g) => [g, []]));
  for (const p of Object.values(state.players)) {
    if (!p.contract && !p.retired && ageOn(p.birthDate, state.date) <= 33) free.get(groupOf(p))?.push(p);
  }
  const clubs = Object.values(state.clubs).sort((a, b) => b.reputation - a.reputation || (a.id < b.id ? -1 : 1));
  for (const club of clubs) {
    const isUser = club.id === state.manager.clubId;
    const level = clubLevel(club);
    const count = (g: Group) => squadOf(state, club).filter((p) => groupOf(p) === g).length;
    const sign = (g: Group) => {
      const list = free.get(g) ?? [];
      let pick: Player | undefined;
      let bestGap = 7;
      for (const p of list) {
        const gap = Math.abs(overall(p) - (level - 7));
        if (gap < bestGap) { bestGap = gap; pick = p; }
      }
      pick ??= newcomer(state, club, rng.pick(GROUPS[g].positions), rng);
      const signed = pick;
      free.set(g, list.filter((p) => p !== signed));
      signPlayer(state, club, signed, 0, rng);
      if (isUser) {
        pushInbox(state, 'transfer', 'emergencySigning', { player: playerName(state, signed.id), position: `@pos.${signed.primaryPosition}` }, [{ kind: 'player', id: signed.id }]);
      }
    };
    for (const g of GROUP_IDS) while (count(g) < GROUPS[g].min) sign(g);
    while (club.squadIds.length < MIN_SQUAD) {
      const short = GROUP_IDS.map((g) => ({ g, missing: GROUPS[g].want - count(g) })).sort((a, b) => b.missing - a.missing)[0];
      sign(short?.g ?? 'MID');
    }
    while (!isUser && club.squadIds.length > MAX_SQUAD) {
      const spare = squadOf(state, club)
        .filter((p) => count(groupOf(p)) > GROUPS[groupOf(p)].min)
        .map((p) => ({ p, keep: overall(p) + (ageOn(p.birthDate, state.date) < 23 ? (p.potential - overall(p)) * 0.4 : 0) }))
        .sort((a, b) => a.keep - b.keep)[0];
      if (!spare) break;
      leaveClub(state, spare.p);
    }
    assignRoles(state, club);
  }
}

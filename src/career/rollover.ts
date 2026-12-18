/** End of a season and the start of the next one, plus the board's yearly objectives. */

import { ageOn, seasonLabel, seasonStart } from '../core/calendar';
import type { Rng } from '../core/rng';
import type {
  Club, Competition, Fixture, GameState, Id, LeagueRules, Player, SeasonHistory, TableRow,
} from '../core/types';
import { overall } from '../engine/ratings';
import { seasonAwards } from './awards';
import { roundCount } from './cup';
import { playerName, pushInbox } from './inbox';
import { cupSurvivors, setupSeason } from './season';
import {
  aiSummerMarket, clubLevel, completeSquads, contractYears, leaveClub, makeContract, squadOf,
} from './squads';
import { computeTable, positionOf } from './table';
import { checkJob, sackNow, seasonReview, setObjectives, summerJobOffer } from './board';
import { prizeMoney, setBudgets } from './finance';
import { joinPreContracts } from './transfers';
import { marketValue } from './valuation';
import { divisionAnchor } from '../world/generate';

const MAX_FREE_AGENTS = 220;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

type League = Competition & { rules: LeagueRules };
const isLeague = (c: Competition): c is League => c.rules.kind === 'league';

export function leagueTable(state: GameState, league: Competition): TableRow[] {
  if (league.rules.kind !== 'league') return [];
  const fixtures = league.fixtureIds.map((id) => state.fixtures[id]).filter((f): f is Fixture => f !== undefined);
  return computeTable(league.clubIds, fixtures, league.rules);
}

/** Index of the last cup round the club took part in; one more than the final if it won. */
export function cupProgress(state: GameState, cup: Competition, clubId: Id): number {
  let reached = -1;
  for (const id of cup.fixtureIds) {
    const f = state.fixtures[id];
    if (f && (f.homeId === clubId || f.awayId === clubId)) reached = Math.max(reached, f.round);
  }
  const rounds = roundCount(cup.clubIds.length);
  return reached === rounds - 1 && cupSurvivors(state, cup, reached)?.[0] === clubId ? rounds : reached;
}

function userCup(state: GameState, clubId: Id): Competition | undefined {
  return Object.values(state.competitions).find((c) => c.type === 'cup' && c.clubIds.includes(clubId));
}

function reviewManager(state: GameState, tables: Record<Id, TableRow[]>, trophies: Id[]): void {
  const m = state.manager;
  const club = m.clubId ? state.clubs[m.clubId] : undefined;
  if (!club) return;
  const position = positionOf(tables[club.leagueId] ?? [], club.id);
  const cup = userCup(state, club.id);
  const met = seasonReview(state, tables[club.leagueId] ?? [], cup ? cupProgress(state, cup, club.id) : 0, trophies.length);
  const target = m.objectives.find((o) => o.kind === 'leaguePosition')?.target ?? position;
  m.reputation = Math.round(clamp(m.reputation + clamp(target - position, -6, 6) * 0.5 + trophies.length * 4, 1, 100));
  m.history.push({ seasonId: state.seasonId, clubId: club.id, competitionId: club.leagueId, position, trophies });
  pushInbox(state, 'board', 'seasonReview', {
    season: seasonLabel(state.seasonId), position, met, total: m.objectives.length, confidence: m.boardConfidence,
  }, [{ kind: 'competition', id: club.leagueId }]);
  checkJob(state);
  if (m.boardConfidence < 10 && state.manager.clubId) sackNow(state);
  else summerJobOffer(state);
}

/** Final tables, champions, awards and the records of clubs, players and the manager. */
function archiveSeason(state: GameState): SeasonHistory {
  const record: SeasonHistory = { seasonId: state.seasonId, champions: {}, finalTables: {}, awards: seasonAwards(state).map((a) => ({ ...a, name: playerName(state, a.playerId) })) };
  const trophies = new Map<Id, Id[]>();
  for (const comp of Object.values(state.competitions)) {
    let winner: Id | undefined;
    if (isLeague(comp)) {
      const table = leagueTable(state, comp);
      record.finalTables[comp.id] = table;
      winner = table[0]?.clubId;
    } else {
      winner = cupSurvivors(state, comp, roundCount(comp.clubIds.length) - 1)?.[0];
    }
    if (!winner) throw new Error(`${comp.id} has no winner at the end of season ${state.seasonId}`);
    record.champions[comp.id] = winner;
    trophies.set(winner, [...(trophies.get(winner) ?? []), comp.id]);
  }
  for (const club of Object.values(state.clubs)) {
    const table = record.finalTables[club.leagueId] ?? [];
    const position = positionOf(table, club.id);
    club.history.push({
      seasonId: state.seasonId, competitionId: club.leagueId, position,
      points: table[position - 1]?.points ?? 0, trophies: trophies.get(club.id) ?? [],
    });
  }
  for (const p of Object.values(state.players)) {
    for (const [competitionId, line] of Object.entries(p.seasonStats)) {
      p.history.push({ seasonId: state.seasonId, clubId: p.contract?.clubId ?? '', competitionId, line });
    }
    p.seasonStats = {};
  }
  prizeMoney(state, record.finalTables);
  reviewManager(state, record.finalTables, trophies.get(state.manager.clubId ?? '') ?? []);
  state.history.push(record);
  return record;
}

function promoteAndRelegate(state: GameState, tables: Record<Id, TableRow[]>): Map<Id, 1 | -1> {
  const moves = new Map<Id, 1 | -1>();
  for (const league of Object.values(state.competitions).filter(isLeague)) {
    const down = league.rules.relegation;
    const lower = down && state.competitions[down.toCompetitionId];
    if (!down || !lower || !isLeague(lower)) continue;
    const out = (tables[league.id] ?? []).slice(-down.count).map((r) => r.clubId);
    const up = (tables[lower.id] ?? []).slice(0, lower.rules.promotion?.count ?? down.count).map((r) => r.clubId);
    league.clubIds = [...league.clubIds.filter((id) => !out.includes(id)), ...up];
    lower.clubIds = [...lower.clubIds.filter((id) => !up.includes(id)), ...out];
    for (const [ids, target, dir] of [[out, lower, -1], [up, league, 1]] as const) {
      for (const id of ids) {
        const club = state.clubs[id];
        if (club) club.leagueId = target.id;
        moves.set(id, dir);
        if (id === state.manager.clubId) {
          pushInbox(state, 'board', dir === 1 ? 'promoted' : 'relegated', { league: target.name }, [{ kind: 'competition', id: target.id }]);
        }
      }
    }
  }
  return moves;
}

/** Clubs drift toward what they achieve, while each division keeps its overall standing. */
function updateReputations(state: GameState, tables: Record<Id, TableRow[]>, moves: ReadonlyMap<Id, 1 | -1>): void {
  for (const table of Object.values(tables)) {
    const byReputation = table.map((r) => state.clubs[r.clubId]).filter((c): c is Club => c !== undefined)
      .sort((a, b) => b.reputation - a.reputation || (a.id < b.id ? -1 : 1));
    table.forEach((row, i) => {
      const club = state.clubs[row.clubId];
      if (!club) return;
      const surprise = byReputation.indexOf(club) - i;
      club.reputation += clamp(surprise * 0.22, -2, 2) + (moves.get(club.id) ?? 0) * 2.5;
    });
  }
  for (const league of Object.values(state.competitions).filter(isLeague)) {
    const nation = league.nationId ? state.nations[league.nationId] : undefined;
    const clubs = league.clubIds.map((id) => state.clubs[id]).filter((c): c is Club => c !== undefined);
    if (!nation || clubs.length === 0) continue;
    // The generator's own mean: strong nations' divisions are built around a capped reputation, and
    // anchoring to the raw one lifted England, Spain and Italy every summer until they bought up
    // the other top divisions (the 10-season soak's top-division drift).
    const anchor = divisionAnchor(nation.reputation, league.tier ?? 1, clubs.length);
    const shift = (anchor - clubs.reduce((s, c) => s + c.reputation, 0) / clubs.length) * 0.5;
    for (const c of clubs) c.reputation = Math.round(clamp(c.reputation + shift, 10, 98));
  }
}


function settleContracts(state: GameState, rng: Rng): void {
  for (const club of Object.values(state.clubs)) {
    const isUser = club.id === state.manager.clubId;
    const level = clubLevel(club);
    for (const p of squadOf(state, club)) {
      if (!p.contract || p.contract.endDate > state.date) continue;
      const o = overall(p);
      const age = ageOn(p.birthDate, state.date);
      const ref = [{ kind: 'player' as const, id: p.id }];
      const useful = o >= (age >= 34 ? level - 8 : level - 13) || (age <= 22 && p.potential >= level - 1);
      if (useful && rng.chance(isUser ? 1 : 0.88)) {
        const years = contractYears(age, rng);
        p.contract = makeContract(state, club, p, years);
        if (isUser) pushInbox(state, 'player', 'contractRenewed', { player: playerName(state, p.id), years, wage: p.contract.wage }, ref);
      } else {
        leaveClub(state, p);
        if (isUser) pushInbox(state, 'player', 'contractEnded', { player: playerName(state, p.id) }, ref);
      }
    }
  }
}

function retirementChance(p: Player, age: number): number {
  const a = p.primaryPosition === 'GK' ? age - 3 : age;
  const base = a < 33 ? 0 : a === 33 ? 0.1 : a === 34 ? 0.2 : a === 35 ? 0.35 : a === 36 ? 0.55 : a === 37 ? 0.75 : 0.92;
  return p.contract ? base : Math.max(base, age >= 31 ? 0.45 : overall(p) < 50 && age >= 24 ? 0.5 : 0.04);
}

/** Retired players leave the save; the season archive keeps the names of award winners. */
function retirePlayers(state: GameState, rng: Rng): void {
  const free: Player[] = [];
  for (const p of Object.values(state.players)) {
    if (p.retired || p.youth) continue;
    if (rng.chance(retirementChance(p, ageOn(p.birthDate, state.date)))) {
      if (p.contract && p.contract.clubId === state.manager.clubId) {
        pushInbox(state, 'player', 'retired', { player: playerName(state, p.id), age: ageOn(p.birthDate, state.date) });
      }
      leaveClub(state, p);
      delete state.players[p.id];
    } else if (!p.contract) free.push(p);
  }
  // Keep the pool of free agents small: the least useful ones quit the game.
  const worth = (p: Player) => overall(p) + Math.max(0, p.potential - overall(p)) * 0.5;
  for (const p of free.sort((a, b) => worth(b) - worth(a)).slice(MAX_FREE_AGENTS)) delete state.players[p.id];
}

function graduateAcademies(state: GameState, rng: Rng): void {
  for (const club of Object.values(state.clubs)) {
    const isUser = club.id === state.manager.clubId;
    const level = clubLevel(club);
    for (const id of [...club.youthIds]) {
      const p = state.players[id];
      if (!p || ageOn(p.birthDate, state.date) < 18) {
        if (p?.contract && p.contract.endDate <= state.date) p.contract = { ...makeContract(state, club, p, 2), role: 'prospect' };
        continue;
      }
      const ref = [{ kind: 'player' as const, id }];
      if (p.potential >= level + 3 || overall(p) >= level - 11) {
        club.youthIds = club.youthIds.filter((x) => x !== id);
        delete p.youth;
        club.squadIds.push(id);
        p.contract = { ...makeContract(state, club, p, rng.int(2, 4)), role: 'prospect' };
        if (isUser) pushInbox(state, 'youth', 'youthPromoted', { player: playerName(state, id), position: `@pos.${p.primaryPosition}` }, ref);
      } else {
        leaveClub(state, p);
      }
    }
  }
}


/**
 * Runs on the evening of 30 June: closes the season, rebuilds the squads and sets up
 * the next one. Afterwards `state.date` is 1 July.
 */
export function rollSeason(state: GameState, rng: Rng): void {
  const { finalTables } = archiveSeason(state);
  const moves = promoteAndRelegate(state, finalTables);
  updateReputations(state, finalTables, moves);
  setBudgets(state);
  joinPreContracts(state);
  settleContracts(state, rng.fork('contracts'));
  retirePlayers(state, rng.fork('retirement'));
  graduateAcademies(state, rng.fork('graduates'));

  const next = state.seasonId + 1;
  state.date = seasonStart(next);
  aiSummerMarket(state, rng.fork('market'));
  completeSquads(state, rng.fork('squads'));

  for (const p of Object.values(state.players)) {
    p.value = marketValue(p, state.date);
    const c = p.condition;
    c.fitness = 100;
    c.sharpness = 50;
    c.form = 0;
    c.yellowCards = 0;
    c.morale = Math.round(c.morale + (58 - c.morale) * 0.5);
    // Fresh copies with the same fields: `delete` (contract on a move, youth, injury...) leaves V8
    // objects in slow dictionary mode, and by the 13th season that made a season about 25 % slower.
    // Only the state holds player objects across days (everything else keeps ids), so this is safe.
    state.players[p.id] = { ...p, condition: { ...c } };
  }
  state.transfers.window = 'summer';
  state.transfers.shortlist = state.transfers.shortlist.filter((id) => state.players[id] && !state.players[id].retired);
  state.transfers.history = state.transfers.history.filter((t) => t.date >= state.date - 3 * 366);
  state.recentReports = {};
  setupSeason(state, next, rng.fork('season'));
  setObjectives(state);
}

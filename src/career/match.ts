/** Team sheets before a match, and everything a result changes afterwards. */

import { attendanceShare, gateMoney } from './finance';
import { recordMinutes } from './morale';
import { Rng } from '../core/rng';
import type {
  Club, Fixture, GameState, Id, Lineup, MatchContext, MatchReport, Player, PlayerStatLine, TeamSheet,
} from '../core/types';
import { isAvailable, pickLineup } from '../engine/lineup';
import { overall } from '../engine/ratings';
import { effectiveRating } from '../engine/strength';
import { playerName, pushInbox } from './inbox';

const BENCH = 9;
const YELLOWS_FOR_BAN = 5;
const KEEP_REPORTS = 10;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Players who can be picked today. Calls up the academy, then unfit players, rather than forfeit. */
export function fieldableSquad(state: GameState, club: Club): Player[] {
  const get = (ids: readonly Id[]) => ids.map((id) => state.players[id]).filter((p): p is Player => p !== undefined);
  const squad = get(club.squadIds);
  const fit = squad.filter((p) => isAvailable(p, state.date));
  const isKeeper = (p: Player) => p.primaryPosition === 'GK';
  if (fit.length < 14 || !fit.some(isKeeper)) {
    const youth = get(club.youthIds).filter((p) => isAvailable(p, state.date)).sort((a, b) => overall(b) - overall(a));
    for (const p of youth) if (fit.length < 16 || (isKeeper(p) && !fit.some(isKeeper))) fit.push(p);
  }
  for (const p of squad) if (fit.length < 11 && !fit.includes(p)) fit.push(p);
  return fit;
}

/** Keeps the user's choices and replaces only the players who cannot play. */
export function repairLineup(saved: Lineup, available: readonly Player[]): Lineup {
  const byId = new Map(available.map((p) => [p.id, p]));
  const used = new Set(saved.slots.map((s) => s.playerId).filter((id) => byId.has(id)));
  const slots = saved.slots.map((s) => {
    if (byId.has(s.playerId)) return s;
    let best: Player | undefined;
    let bestScore = -Infinity;
    for (const p of available) {
      if (used.has(p.id)) continue;
      const wrongRole = (p.primaryPosition === 'GK') !== (s.position === 'GK');
      const score = effectiveRating(p, s.position) - (wrongRole ? 200 : 0);
      if (score > bestScore) { best = p; bestScore = score; }
    }
    if (!best) return s;
    used.add(best.id);
    return { ...s, playerId: best.id };
  });
  const bench = saved.bench.filter((id) => byId.has(id) && !used.has(id));
  const rest = available.filter((p) => !used.has(p.id) && !bench.includes(p.id)).sort((a, b) => overall(b) - overall(a));
  if (!bench.some((id) => byId.get(id)?.primaryPosition === 'GK')) {
    const keeper = rest.find((p) => p.primaryPosition === 'GK');
    if (keeper) bench.unshift(keeper.id);
  }
  for (const p of rest) if (bench.length < BENCH && p.primaryPosition !== 'GK') bench.push(p.id);
  return { ...saved, slots, bench: bench.slice(0, BENCH) };
}

export function teamSheet(state: GameState, clubId: Id): TeamSheet {
  const club = state.clubs[clubId];
  if (!club) throw new Error(`Unknown club ${clubId}`);
  const squad = fieldableSquad(state, club);
  const saved = clubId === state.manager.clubId ? state.manager.lineup : undefined;
  const lineup = saved ? repairLineup(saved, squad) : pickLineup(squad, club.tactics, BENCH);
  const ids = [...lineup.slots.map((s) => s.playerId), ...lineup.bench];
  const players: Record<Id, Player> = {};
  let morale = 0;
  for (const id of ids) {
    const p = state.players[id];
    if (p) { players[id] = p; morale += p.condition.morale / ids.length; }
  }
  return { clubId, lineup, players, morale: Math.round(morale) };
}

export function matchContext(state: GameState, fixtureId: Id): MatchContext {
  const fixture = state.fixtures[fixtureId];
  const comp = fixture && state.competitions[fixture.competitionId];
  if (!fixture || !comp) throw new Error(`Unknown fixture ${fixtureId}`);
  const ctx: MatchContext = {
    fixtureId, date: fixture.date, competitionId: comp.id, importance: 0.45,
    home: teamSheet(state, fixture.homeId), away: teamSheet(state, fixture.awayId),
    ...(state.settings.injuries && state.settings.injuries !== 'normal' ? { injuryFactor: state.settings.injuries === 'low' ? 0.5 : 1.6 } : {}),
  };
  if (comp.rules.kind === 'cup') {
    const isFinal = comp.rules.roundKeys[fixture.round] === 'cup.final';
    ctx.knockout = { extraTime: comp.rules.extraTime, penalties: comp.rules.penalties };
    ctx.importance = isFinal ? 1 : 0.6;
    if (isFinal) ctx.neutralVenue = true;
  } else if (fixture.round >= (comp.clubIds.length - 1) * 2 - 5) {
    ctx.importance = 0.65;
  }
  return ctx;
}

/** Every match has its own stream, so results do not depend on the order of play. */
export const matchRng = (state: GameState, fixtureId: Id): Rng => new Rng(`${state.seed}:match:${fixtureId}`);

export function emptyStatLine(): PlayerStatLine {
  return {
    apps: 0, starts: 0, minutes: 0, goals: 0, assists: 0, yellow: 0, red: 0, cleanSheets: 0, ratingSum: 0, xg: 0, shots: 0,
  };
}

/** Applies a finished match: result, player stats, condition, bans, injuries and the user's report. */
export function recordReport(state: GameState, fixture: Fixture, report: MatchReport, rng: Rng): void {
  const home = state.clubs[fixture.homeId];
  const away = state.clubs[fixture.awayId];
  if (!home || !away) throw new Error(`Fixture ${fixture.id} has an unknown club`);
  if (fixture.result) throw new Error(`Fixture ${fixture.id} already has a result`);
  const { summary } = report;
  summary.attendance = Math.round(home.stadium.capacity * attendanceShare(state, home, away, rng.normal(0, 0.05)));
  fixture.result = summary;
  gateMoney(state, fixture);
  recordMinutes(state, fixture.homeId, report.minutes);
  recordMinutes(state, fixture.awayId, report.minutes);

  const cameOn = new Set(report.events.filter((e) => e.type === 'sub').map((e) => e.otherPlayerId));
  const straightRed = new Set(report.events.filter((e) => e.type === 'red').map((e) => e.playerId));
  const userClubId = state.manager.clubId;

  for (const club of [home, away]) {
    const isHome = club === home;
    const margin = isHome ? summary.homeGoals - summary.awayGoals : summary.awayGoals - summary.homeGoals;
    const conceded = isHome ? summary.awayGoals : summary.homeGoals;
    const mood = margin > 0 ? 1.2 : margin < 0 ? -1.2 : 0;
    for (const id of [...club.squadIds, ...club.youthIds]) {
      const p = state.players[id];
      if (!p) continue;
      const c = p.condition;
      const minutes = report.minutes[id];
      if (minutes === undefined) {
        // A ban is served by missing a match.
        if (c.suspendedMatches > 0) c.suspendedMatches--;
        if (!p.youth) {
          const overlooked = (p.contract?.role === 'star' || p.contract?.role === 'important') && isAvailable(p, state.date);
          c.morale = clamp(c.morale + mood * 0.5 - (overlooked ? 0.8 : 0), 0, 100);
        }
        continue;
      }
      const line = (p.seasonStats[fixture.competitionId] ??= emptyStatLine());
      const rating = report.ratings[id] ?? 6;
      line.apps++;
      if (!cameOn.has(id)) line.starts++;
      line.minutes += minutes;
      line.ratingSum = Math.round((line.ratingSum + rating) * 10) / 10;
      if (conceded === 0 && minutes >= 60 && /^(GK|CB|[LR]W?B)$/.test(p.primaryPosition)) line.cleanSheets++;
      c.form = Math.round((c.form === 0 ? rating : c.form * 0.75 + rating * 0.25) * 100) / 100;
      c.fitness = report.fitnessAfter[id] ?? c.fitness;
      c.sharpness = Math.round(clamp(c.sharpness + (minutes / 90) * 12, 0, 100));
      c.morale = clamp(c.morale + mood + 0.5 + (rating - 6.5) * 0.4, 0, 100);
    }
  }

  for (const g of summary.goals) {
    const scorer = state.players[g.scorerId]?.seasonStats[fixture.competitionId];
    const assister = g.assistId ? state.players[g.assistId]?.seasonStats[fixture.competitionId] : undefined;
    if (scorer && !g.ownGoal) {
      scorer.goals++;
      payGoalBonus(state, g.scorerId);
    }
    if (assister) assister.assists++;
  }
  for (const { playerId, kind } of report.cards) {
    const p = state.players[playerId];
    const line = p?.seasonStats[fixture.competitionId];
    if (!p || !line) continue;
    const c = p.condition;
    if (kind === 'yellow') {
      line.yellow++;
      if (++c.yellowCards >= YELLOWS_FOR_BAN) { c.yellowCards = 0; c.suspendedMatches += 1; }
    } else {
      line.red++;
      c.suspendedMatches += straightRed.has(playerId) ? rng.int(2, 3) : 1;
    }
    if (c.suspendedMatches > 0 && p.contract?.clubId === userClubId && userClubId) {
      pushInbox(state, 'player', 'suspended', { player: playerName(state, playerId), matches: c.suspendedMatches }, [{ kind: 'player', id: playerId }]);
    }
  }
  for (const { playerId, injury } of report.injuries) {
    const p = state.players[playerId];
    if (!p) continue;
    p.condition.injury = injury;
    if (userClubId && p.contract?.clubId === userClubId) {
      pushInbox(
        state, 'injury', 'injury',
        { player: playerName(state, playerId), injury: `@${injury.type}`, days: injury.returnDate - injury.startDate },
        [{ kind: 'player', id: playerId }],
      );
    }
  }

  if (userClubId === home.id || userClubId === away.id) {
    const isHome = userClubId === home.id;
    const own = isHome ? summary.homeGoals : summary.awayGoals;
    const theirs = isHome ? summary.awayGoals : summary.homeGoals;
    state.recentReports[fixture.id] = report;
    for (const id of Object.keys(state.recentReports).slice(0, -KEEP_REPORTS)) delete state.recentReports[id];
    const message = pushInbox(
      state, 'match', own > theirs ? 'matchWon' : own < theirs ? 'matchLost' : 'matchDrawn',
      { opponent: (isHome ? away : home).name, score: `${own}-${theirs}` },
      [{ kind: 'fixture', id: fixture.id }],
    );
    // The player has just seen the result, so the message is only a record.
    const item = state.inbox.find((m) => m.id === message);
    if (item) item.read = true;
  }
}

/** A goal bonus in the scorer's contract is paid by his club at once (M4.3). */
export function payGoalBonus(state: GameState, playerId: Id): void {
  const contract = state.players[playerId]?.contract;
  const bonus = contract?.goalBonus;
  const club = contract && state.clubs[contract.clubId];
  if (!bonus || !club) return;
  club.finances.balance -= bonus;
  club.finances.ledger.push({ date: state.date, kind: 'bonus', amount: -bonus });
}

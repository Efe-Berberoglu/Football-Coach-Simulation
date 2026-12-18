/** Read-only view models built from the game state. Never returns references the UI could mutate. */

import { emptyStatLine, fieldableSquad } from '../career/match';
import { pickLineup } from '../engine/lineup';
import { leagueTable } from '../career/rollover';
import { squadOf } from '../career/squads';
import { isScouted } from '../career/transfers';
import { tacticWarnings } from '../career/tactics';
import { ACADEMY_SIZE } from '../career/youth';
import { moraleReasons, playingShare, ROLE_MINUTES, targetMorale } from '../career/morale';
import { wageDemand } from '../career/commands';
import { ageOn } from '../core/calendar';
import { hashSeed } from '../core/rng';
import type {
  Club, Competition, Fixture, GameState, Id, MatchReport, Player, PlayerStatLine, Position, Side,
} from '../core/types';
import { abilitiesOf } from '../engine/abilities';
import { headline, overall } from '../engine/ratings';
import { conditionFactors, effectiveRating } from '../engine/strength';
import type {
  Character, ClubChoice, ClubRef, CompetitionRef, FixtureView, HomeView, LineupView, MatchPlayerLine, MatchView, MoodView, PlayerRow, PlayerView, YouthView,
  SeasonSummary, SquadView, StaffReport, TableView,
} from './views';

/** From goalkeeper to striker, the order of team sheets. */
const ORDER: readonly Position[] = ['GK', 'RB', 'RWB', 'CB', 'LB', 'LWB', 'DM', 'RM', 'CM', 'LM', 'AM', 'RW', 'LW', 'ST'];

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function clubRef(state: GameState, id: Id): ClubRef {
  const c = state.clubs[id];
  if (!c) return { id, name: '?', shortName: '?', abbr: '???', colors: { primary: '#64748b', secondary: '#ffffff' }, badge: { shape: 'circle', pattern: 'plain', symbol: 'star' } };
  return { id, name: c.name, shortName: c.shortName, abbr: c.abbr, colors: { ...c.colors }, badge: { ...c.badge } };
}

function userClub(state: GameState): Club {
  const club = state.manager.clubId ? state.clubs[state.manager.clubId] : undefined;
  if (!club) throw new Error('No club chosen');
  return club;
}

export const fullName = (p: Player | undefined) => (p ? (p.knownAs ?? `${p.firstName} ${p.lastName}`) : '?');

export function fixtureView(state: GameState, f: Fixture): FixtureView {
  const comp = state.competitions[f.competitionId];
  const view: FixtureView = {
    id: f.id, date: f.date, competitionId: f.competitionId, competition: comp?.name ?? '?', type: comp?.type ?? 'league',
    round: f.round, home: clubRef(state, f.homeId), away: clubRef(state, f.awayId),
  };
  if (comp?.rules.kind === 'cup') view.roundKey = comp.rules.roundKeys[f.round] ?? 'cup.final';
  const me = state.manager.clubId;
  if (me === f.homeId) view.userSide = 'home';
  else if (me === f.awayId) view.userSide = 'away';
  if (f.result) {
    const { homeGoals: h, awayGoals: a, aet, shootout } = f.result;
    view.score = [h, a];
    if (aet) view.aet = true;
    if (shootout) view.shootout = { ...shootout };
    if (view.userSide) {
      const margin = (h - a || (shootout ? shootout.home - shootout.away : 0)) * (view.userSide === 'home' ? 1 : -1);
      view.outcome = margin > 0 ? 'W' : margin < 0 ? 'L' : 'D';
    }
  }
  return view;
}

/** Average of the 14 best players: what "first-team level" means at the user's club. */
function squadLevel(state: GameState): number {
  if (!state.manager.clubId) return 65;
  const best = squadOf(state, userClub(state)).map((p) => overall(p)).sort((a, b) => b - a).slice(0, 14);
  return best.length > 0 ? best.reduce((a, b) => a + b, 0) / best.length : 65;
}

/**
 * Stars are relative to the user's squad, 4 rating points each. The error is stable per
 * player, so the opinion does not jump around, and it shrinks with age and better staff.
 */
function staffReport(state: GameState, p: Player, age: number, ovr: number, level: number): StaffReport {
  const stars = (v: number) => clamp(Math.round((3 + (v - level) / 4) * 2) / 2, 0.5, 5);
  const ability = stars(ovr);
  if (age >= 29) return { ability, potential: [ability, ability], confidence: 'high' };
  const staff = Math.max(8, ...(state.manager.clubId ? userClub(state).staff.map((s) => s.ability) : []));
  const known = (p.contract !== undefined && p.contract.clubId === state.manager.clubId) || isScouted(state, p.id) ? 1 : 1.5;
  const spread = clamp(12 - (age - 16) * 1.1, 2, 12) * (1.3 - staff / 40) * known;
  const bias = ((hashSeed(`${state.seed}:${p.id}`)[0] % 1000) / 1000 - 0.5) * spread;
  const low = Math.max(ability, stars(p.potential + bias - spread / 2));
  return {
    ability, potential: [low, Math.max(low, stars(p.potential + bias + spread / 2))],
    confidence: spread <= 4 ? 'high' : spread <= 8 ? 'medium' : 'low',
  };
}

function characterOf({ personality: c }: Player): Character {
  if (c.professionalism >= 16) return 'model';
  if (c.professionalism >= 13 && c.ambition >= 13) return 'driven';
  if (c.professionalism <= 6) return 'casual';
  if (c.temperament <= 5) return 'temperamental';
  if (c.ambition >= 16) return 'ambitious';
  return c.loyalty >= 16 ? 'loyal' : 'balanced';
}
function seasonTotal(p: Player): PlayerStatLine {
  const total = emptyStatLine();
  for (const line of Object.values(p.seasonStats)) {
    for (const key of Object.keys(total) as (keyof PlayerStatLine)[]) total[key] += line[key];
  }
  return total;
}

export function playerRow(state: GameState, p: Player, level = squadLevel(state)): PlayerRow {
  const ovr = overall(p);
  const age = ageOn(p.birthDate, state.date);
  const others = (Object.entries(p.positions) as [Position, number][])
    .filter(([pos]) => pos !== p.primaryPosition).sort((a, b) => b[1] - a[1]).map(([pos]) => pos);
  const c = p.condition;
  return {
    id: p.id, name: fullName(p), position: p.primaryPosition, otherPositions: others, age,
    nation: state.nations[p.nationId]?.name ?? '?', overall: ovr, report: staffReport(state, p, age, ovr, level),
    value: p.value, wage: p.contract?.wage ?? 0,
    ...(p.contract ? { contractEnd: p.contract.endDate, role: p.contract.role } : {}),
    fitness: Math.round(c.fitness), sharpness: Math.round(c.sharpness), morale: Math.round(c.morale),
    form: Math.round(c.form * 10) / 10, ...(c.injury ? { injury: { ...c.injury } } : {}),
    suspendedMatches: c.suspendedMatches, youth: p.youth ?? false, season: seasonTotal(p),
  };
}

/** Morale reasons, promise and talk state for the user's own player. */
function moodOf(state: GameState, p: Player): MoodView {
  const time = playingShare(p);
  return {
    target: Math.round(targetMorale(moraleReasons(state, p))),
    reasons: moraleReasons(state, p).sort((a, b) => a.delta - b.delta),
    ...(time ? { minutesShare: Math.round(time.share * 100), expectedShare: Math.round(ROLE_MINUTES[p.contract?.role ?? 'rotation'] * 100) } : {}),
    ...(p.promise ? { promise: { due: p.promise.due, expected: Math.round(p.promise.expected * 100) } } : {}),
    transferRequest: p.transferRequest !== undefined,
    nextTalk: p.lastTalk !== undefined && state.date - p.lastTalk < 7 ? p.lastTalk + 7 : null,
  };
}

export function playerView(state: GameState, id: Id): PlayerView | null {
  const p = state.players[id];
  if (!p) return null;
  const club = p.contract ? state.clubs[p.contract.clubId] : undefined;
  const isOwn = club !== undefined && club.id === state.manager.clubId;
  return {
    ...playerRow(state, p), isOwn, ...(club ? { club: clubRef(state, club.id) } : {}),
    birthDate: p.birthDate, heightCm: p.heightCm, foot: p.foot, attributes: { ...p.attributes },
    headline: headline(p.attributes, p.primaryPosition === 'GK'), weakFoot: p.weakFoot, skillMoves: p.skillMoves, abilities: abilitiesOf(p),
    ...(isOwn ? { character: characterOf(p), mood: moodOf(state, p) } : {}),
    conditionEffects: conditionFactors(p),
    ...(isOwn && p.contract ? { wageDemand: wageDemand(p, club, p.contract.role) } : {}),
    history: [...p.history].reverse().map((h) => ({
      ...h, line: { ...h.line }, club: state.clubs[h.clubId]?.shortName ?? '?',
      competition: state.competitions[h.competitionId]?.shortName ?? '?',
    })),
  };
}

export function squadView(state: GameState): SquadView {
  const club = userClub(state);
  const level = squadLevel(state);
  const byRating = (a: PlayerRow, b: PlayerRow) => b.overall - a.overall;
  const players = squadOf(state, club).map((p) => playerRow(state, p, level)).sort(byRating);
  const youth = club.youthIds.map((id) => state.players[id]).filter((p): p is Player => p !== undefined)
    .map((p) => playerRow(state, p, level)).sort(byRating);
  return { players, youth, wageTotal: players.reduce((s, p) => s + p.wage, 0), wageBudget: club.finances.wageBudget };
}

export function lineupView(state: GameState): LineupView {
  const club = userClub(state);
  const lineup = structuredClone(state.manager.lineup ?? pickLineup(fieldableSquad(state, club), club.tactics));
  const unavailable: LineupView['unavailable'] = {};
  for (const p of squadOf(state, club)) {
    if (p.condition.injury) unavailable[p.id] = 'injured';
    else if (p.condition.suspendedMatches > 0) unavailable[p.id] = 'suspended';
  }
  const slotRatings: Record<string, number> = {};
  let sum = 0;
  for (const s of lineup.slots) {
    const p = state.players[s.playerId];
    const rating = p ? Math.round(effectiveRating(p, s.position)) : 0;
    slotRatings[s.slot] = rating;
    sum += rating;
  }
  return { lineup, unavailable, slotRatings, average: Math.round((sum / 11) * 10) / 10, warnings: tacticWarnings(state, lineup) };
}

export function competitionRefs(state: GameState): CompetitionRef[] {
  const me = state.manager.clubId;
  return Object.values(state.competitions).map((c) => ({
    id: c.id, name: c.name, type: c.type, nation: (c.nationId && state.nations[c.nationId]?.name) || '?',
    isUser: me !== undefined && c.clubIds.includes(me),
  })).sort((a, b) => Number(b.isUser) - Number(a.isUser));
}

export function tableView(state: GameState, competitionId: Id): TableView | null {
  const comp = state.competitions[competitionId];
  if (!comp || comp.rules.kind !== 'league') return null;
  const { promotion, relegation } = comp.rules;
  const table = leagueTable(state, comp);
  const started = table.some((r) => r.played > 0);
  return {
    competitionId, name: comp.name, tier: comp.tier ?? 1,
    rows: table.map((r, i) => {
      const zone = !started ? undefined : promotion && i < promotion.count ? 'promotion' as const
        : relegation && i >= table.length - relegation.count ? 'relegation' as const
        : !promotion && i === 0 ? 'champion' as const : undefined;
      return { ...r, club: clubRef(state, r.clubId), isUser: r.clubId === state.manager.clubId, ...(zone ? { zone } : {}) };
    }),
  };
}

export function fixtureList(state: GameState, competitionId?: Id): FixtureView[] {
  const me = state.manager.clubId;
  return Object.values(state.fixtures)
    .filter((f) => (competitionId ? f.competitionId === competitionId : f.homeId === me || f.awayId === me))
    .sort((a, b) => a.date - b.date || (a.id < b.id ? -1 : 1))
    .map((f) => fixtureView(state, f));
}

export function matchView(state: GameState, fixtureId: Id, report?: MatchReport): MatchView | null {
  const f = state.fixtures[fixtureId];
  const r = report ?? state.recentReports[fixtureId];
  if (!f || !r) return null;
  const cameOn = new Set(r.events.filter((e) => e.type === 'sub').map((e) => e.otherPlayerId));
  const lines = (side: Side): MatchPlayerLine[] => {
    const club = state.clubs[side === 'home' ? f.homeId : f.awayId];
    const ids = new Set([...(club?.squadIds ?? []), ...(club?.youthIds ?? [])]);
    return Object.entries(r.minutes).filter(([id]) => ids.has(id)).map(([id, minutes]) => ({
      id, name: fullName(state.players[id]), position: state.players[id]?.primaryPosition ?? 'CM', minutes,
      rating: r.ratings[id] ?? 0,
      goals: r.summary.goals.filter((g) => g.scorerId === id && !g.ownGoal).length,
      assists: r.summary.goals.filter((g) => g.assistId === id).length,
      yellow: r.cards.some((c) => c.playerId === id && c.kind === 'yellow'),
      red: r.cards.some((c) => c.playerId === id && c.kind === 'red'),
      starter: !cameOn.has(id),
    })).sort((a, b) => Number(b.starter) - Number(a.starter) || ORDER.indexOf(a.position) - ORDER.indexOf(b.position));
  };
  return {
    fixture: fixtureView(state, f), attendance: r.summary.attendance ?? 0, stadium: state.clubs[f.homeId]?.stadium.name ?? '',
    stats: structuredClone(r.summary.stats),
    events: r.events.map((e) => ({
      ...e, ...(e.playerId ? { player: fullName(state.players[e.playerId]) } : {}),
      ...(e.otherPlayerId ? { otherPlayer: fullName(state.players[e.otherPlayerId]) } : {}),
    })),
    home: lines('home'), away: lines('away'), ...(r.manOfTheMatch ? { manOfTheMatch: r.manOfTheMatch } : {}),
    explanation: structuredClone(r.explanation),
  };
}

export function homeView(state: GameState): HomeView {
  const club = userClub(state);
  const own = Object.values(state.fixtures).filter((f) => f.homeId === club.id || f.awayId === club.id).sort((a, b) => a.date - b.date);
  const next = own.find((f) => !f.result);
  const table = tableView(state, club.leagueId)?.rows ?? [];
  const index = table.findIndex((r) => r.isUser);
  const from = clamp(index - 2, 0, Math.max(0, table.length - 5));
  const squad = squadOf(state, club);
  const count = (test: (p: Player) => boolean) => squad.filter(test).length;
  return {
    date: state.date, seasonId: state.seasonId, managerName: state.manager.name, club: clubRef(state, club.id),
    league: { id: club.leagueId, name: state.competitions[club.leagueId]?.name ?? '?' },
    position: index + 1, clubCount: table.length, boardConfidence: state.manager.boardConfidence,
    objectives: structuredClone(state.manager.objectives),
    ...(next ? { next: { ...fixtureView(state, next), isToday: next.date === state.date } } : {}),
    recent: own.filter((f) => f.result).slice(-5).reverse().map((f) => fixtureView(state, f)),
    tableExcerpt: table.slice(from, from + 5),
    inbox: structuredClone(state.inbox.slice(-6).reverse()), unread: state.inbox.filter((m) => !m.read).length,
    alerts: {
      injured: count((p) => p.condition.injury !== undefined), suspended: count((p) => p.condition.suspendedMatches > 0),
      tired: count((p) => p.condition.fitness < 75), expiring: count((p) => (p.contract?.endDate ?? Infinity) - state.date < 365),
    },
    transferWindow: state.transfers.window, settings: { ...state.settings },
  };
}

function expectedPosition(state: GameState, club: Club, league: Competition): number {
  const better = league.clubIds.filter((id) => (state.clubs[id]?.reputation ?? 0) > club.reputation).length;
  return Math.min(league.clubIds.length - 3, better + 3);
}

/** Clubs the user may manage, best league and club first within each nation. */
export function clubChoices(state: GameState): ClubChoice[] {
  return Object.values(state.competitions).filter((c) => c.type === 'league').flatMap((league) =>
    league.clubIds.map((id) => state.clubs[id]).filter((c): c is Club => c !== undefined)
      .sort((a, b) => b.reputation - a.reputation)
      .map((club) => {
        const best = squadOf(state, club).map((p) => overall(p)).sort((a, b) => b - a).slice(0, 11);
        return {
          club: clubRef(state, club.id), leagueId: league.id, league: league.name, tier: league.tier ?? 1,
          nation: state.nations[club.nationId]?.name ?? '?', reputation: club.reputation,
          squadRating: Math.round(best.reduce((s, v) => s + v, 0) / Math.max(1, best.length)),
          transferBudget: club.finances.transferBudget, wageBudget: club.finances.wageBudget,
          stadium: club.stadium.name, capacity: club.stadium.capacity, ...(club.managerName ? { managerName: club.managerName } : {}), expectedPosition: expectedPosition(state, club, league),
        };
      }));
}

export function seasonSummary(state: GameState, seasonId: number): SeasonSummary | null {
  const h = state.history.find((x) => x.seasonId === seasonId);
  const mine = state.manager.history.find((x) => x.seasonId === seasonId);
  if (!h || !mine) return null;
  const prefix = `${mine.competitionId}:`;
  return {
    seasonId, league: state.competitions[mine.competitionId]?.name ?? '?', position: mine.position ?? 0,
    champions: Object.entries(h.champions).map(([comp, clubId]) => ({
      competition: state.competitions[comp]?.name ?? '?', club: clubRef(state, clubId), isUser: clubId === mine.clubId,
    })),
    awards: h.awards.filter((a) => a.key.startsWith(prefix) && !a.key.includes(':team:')).map((a) => ({
      key: `award.${a.key.slice(prefix.length)}`, player: a.name ?? fullName(state.players[a.playerId]),
      club: state.clubs[a.clubId]?.shortName ?? '?', ...(a.value !== undefined ? { value: a.value } : {}),
    })),
  };
}

/** The academy screen. */
export function youthView(state: GameState): YouthView {
  const club = state.manager.clubId ? state.clubs[state.manager.clubId] : undefined;
  if (!club) return { players: [], preview: null, nextIntake: null, size: ACADEMY_SIZE };
  const level = squadLevel(state);
  const next = state.calendar.filter((e) => e.kind === 'youthIntake' && e.refId === club.nationId && e.date >= state.date).sort((a, b) => a.date - b.date)[0];
  return {
    players: club.youthIds.flatMap((id) => { const p = state.players[id]; return p ? [playerRow(state, p, level)] : []; })
      .sort((a, b) => b.report.potential[1] - a.report.potential[1] || b.overall - a.overall),
    preview: club.intakePreview ? { ...club.intakePreview } : null,
    nextIntake: next?.date ?? null,
    size: ACADEMY_SIZE,
  };
}
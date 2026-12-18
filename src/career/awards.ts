/**
 * End-of-season league awards: individual honours and 4-3-3 Team of the Season.
 */

import { ageOn, seasonStart } from '../core/calendar';
import type {
  Competition,
  GameState,
  Id,
  Player,
  PlayerStatLine,
  Position,
  SeasonHistory,
} from '../core/types';
import { FORMATIONS } from '../engine/formations';

/** Single season award entry stored in `SeasonHistory['awards']`. */
export type Award = SeasonHistory['awards'][number];

interface Candidate {
  readonly player: Player;
  readonly clubId: Id;
  readonly stats: PlayerStatLine;
  readonly avgRating: number;
}

const MATCHES_PER_OPPONENT = 2;
const MINUTES_PER_MATCH = 90;
const PLAYER_OF_SEASON_MIN_PCT = 60;
const YOUNG_PLAYER_MIN_PCT = 35;
const YOUNG_PLAYER_MAX_AGE = 21;
const TEAM_OF_SEASON_MIN_PCT = 50;
const GOAL_ASSIST_RATING_BONUS = 0.01;
const FLOAT_EPSILON = 1e-12;

const SLOT_ACCEPTED_POSITIONS: Readonly<Partial<Record<Position, readonly Position[]>>> = {
  GK: ['GK'],
  CB: ['CB'],
  LB: ['LB', 'LWB'],
  RB: ['RB', 'RWB'],
  CM: ['CM', 'DM', 'AM'],
  LW: ['LW', 'LM'],
  RW: ['RW', 'RM'],
  ST: ['ST'],
};

/** Lexicographical, locale-independent id comparison. */
function compareIds(a: Id, b: Id): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

/** Descending comparison for floating-point scores that ignores representation noise. */
function compareFloatDesc(a: number, b: number): number {
  const diff = b - a;
  if (Math.abs(diff) <= FLOAT_EPSILON) return 0;
  return diff;
}

/** Rounds a number to two decimal places. */
function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/** True when `minutes` is at least `pct`% of `possibleMinutes` using exact integer scaling. */
function hasMinuteShare(minutes: number, possibleMinutes: number, pct: number): boolean {
  return possibleMinutes > 0 && minutes > 0 && minutes * 100 >= possibleMinutes * pct;
}

/** True when a player's primary position can fill a 4-3-3 slot position. */
function acceptsPosition(slotPosition: Position, primaryPosition: Position): boolean {
  const allowed = SLOT_ACCEPTED_POSITIONS[slotPosition];
  return allowed !== undefined ? allowed.includes(primaryPosition) : primaryPosition === slotPosition;
}

/** Returns the highest-ranked item (where `compare(a, b) < 0` means `a` wins) without mutating. */
function pickBest<T>(
  items: readonly T[],
  compare: (a: T, b: T) => number,
): T | undefined {
  let best: T | undefined;
  for (const item of items) {
    if (best === undefined || compare(item, best) < 0) {
      best = item;
    }
  }
  return best;
}

/** Comparison score for Player of the Season and Young Player of the Season. */
function seasonRatingScore(candidate: Candidate): number {
  return (
    candidate.avgRating +
    GOAL_ASSIST_RATING_BONUS * (candidate.stats.goals + candidate.stats.assists)
  );
}

/** Comparator for Player / Young Player: boosted rating desc, raw rating desc, minutes desc, id asc. */
function compareSeasonPlayer(a: Candidate, b: Candidate): number {
  return (
    compareFloatDesc(seasonRatingScore(a), seasonRatingScore(b)) ||
    compareFloatDesc(a.avgRating, b.avgRating) ||
    b.stats.minutes - a.stats.minutes ||
    compareIds(a.player.id, b.player.id)
  );
}

/** Comparator for Team of the Season slots: raw average rating desc, minutes desc, id asc. */
function compareTeamSlot(a: Candidate, b: Candidate): number {
  return (
    compareFloatDesc(a.avgRating, b.avgRating) ||
    b.stats.minutes - a.stats.minutes ||
    compareIds(a.player.id, b.player.id)
  );
}

/** Collects league candidates in deterministic player-id order without mutating state. */
function collectCandidates(
  state: GameState,
  league: Competition,
  clubSet: ReadonlySet<Id>,
): Candidate[] {
  const candidates: Candidate[] = [];

  for (const player of Object.values(state.players)) {
    const clubId = player.contract?.clubId;
    if (clubId === undefined || !clubSet.has(clubId)) continue;

    const stats = player.seasonStats[league.id];
    if (stats === undefined) continue;

    const avgRating = stats.apps > 0 ? stats.ratingSum / stats.apps : 0;
    candidates.push({ player, clubId, stats, avgRating });
  }

  candidates.sort((a, b) => compareIds(a.player.id, b.player.id));
  return candidates;
}

/**
 * Computes all season awards for a single league competition:
 * top scorer, top assists, player of the season, young player of the season,
 * golden glove, and the 11-slot 4-3-3 team of the season.
 */
export function leagueAwards(state: GameState, league: Competition): Award[] {
  const clubSet = new Set<Id>(league.clubIds);
  if (clubSet.size === 0) return [];

  const candidates = collectCandidates(state, league, clubSet);
  if (candidates.length === 0) return [];

  const possibleMinutes = Math.max(0, clubSet.size - 1) * MATCHES_PER_OPPONENT * MINUTES_PER_MATCH;
  const startDate = seasonStart(league.seasonId);
  const awards: Award[] = [];

  const topScorer = pickBest(
    candidates.filter((c) => c.stats.goals > 0),
    (a, b) =>
      b.stats.goals - a.stats.goals ||
      b.stats.assists - a.stats.assists ||
      a.stats.minutes - b.stats.minutes ||
      compareIds(a.player.id, b.player.id),
  );
  if (topScorer !== undefined) {
    awards.push({
      key: `${league.id}:topScorer`,
      playerId: topScorer.player.id,
      clubId: topScorer.clubId,
      value: topScorer.stats.goals,
    });
  }

  const topAssists = pickBest(
    candidates.filter((c) => c.stats.assists > 0),
    (a, b) =>
      b.stats.assists - a.stats.assists ||
      b.stats.goals - a.stats.goals ||
      a.stats.minutes - b.stats.minutes ||
      compareIds(a.player.id, b.player.id),
  );
  if (topAssists !== undefined) {
    awards.push({
      key: `${league.id}:topAssists`,
      playerId: topAssists.player.id,
      clubId: topAssists.clubId,
      value: topAssists.stats.assists,
    });
  }

  const playerOfSeason = pickBest(
    candidates.filter(
      (c) =>
        c.stats.apps > 0 &&
        hasMinuteShare(c.stats.minutes, possibleMinutes, PLAYER_OF_SEASON_MIN_PCT),
    ),
    compareSeasonPlayer,
  );
  if (playerOfSeason !== undefined) {
    awards.push({
      key: `${league.id}:playerOfSeason`,
      playerId: playerOfSeason.player.id,
      clubId: playerOfSeason.clubId,
      value: round2(playerOfSeason.avgRating),
    });
  }

  const youngPlayer = pickBest(
    candidates.filter(
      (c) =>
        c.stats.apps > 0 &&
        hasMinuteShare(c.stats.minutes, possibleMinutes, YOUNG_PLAYER_MIN_PCT) &&
        ageOn(c.player.birthDate, startDate) <= YOUNG_PLAYER_MAX_AGE,
    ),
    compareSeasonPlayer,
  );
  if (youngPlayer !== undefined) {
    awards.push({
      key: `${league.id}:youngPlayer`,
      playerId: youngPlayer.player.id,
      clubId: youngPlayer.clubId,
      value: round2(youngPlayer.avgRating),
    });
  }

  const goldenGlove = pickBest(
    candidates.filter((c) => c.player.primaryPosition === 'GK' && c.stats.cleanSheets > 0),
    (a, b) =>
      b.stats.cleanSheets - a.stats.cleanSheets ||
      a.stats.minutes - b.stats.minutes ||
      compareFloatDesc(a.avgRating, b.avgRating) ||
      compareIds(a.player.id, b.player.id),
  );
  if (goldenGlove !== undefined) {
    awards.push({
      key: `${league.id}:goldenGlove`,
      playerId: goldenGlove.player.id,
      clubId: goldenGlove.clubId,
      value: goldenGlove.stats.cleanSheets,
    });
  }

  const teamEligible = candidates.filter(
    (c) =>
      c.stats.apps > 0 &&
      hasMinuteShare(c.stats.minutes, possibleMinutes, TEAM_OF_SEASON_MIN_PCT),
  );
  const usedInTeam = new Set<Id>();

  for (const slot of FORMATIONS['4-3-3']) {
    const winner = pickBest(
      teamEligible.filter(
        (c) => !usedInTeam.has(c.player.id) && acceptsPosition(slot.position, c.player.primaryPosition),
      ),
      compareTeamSlot,
    );
    if (winner !== undefined) {
      usedInTeam.add(winner.player.id);
      awards.push({
        key: `${league.id}:team:${slot.slot}`,
        playerId: winner.player.id,
        clubId: winner.clubId,
        value: round2(winner.avgRating),
      });
    }
  }

  return awards;
}

/** Computes season awards for every league competition in ascending competition-id order. */
export function seasonAwards(state: GameState): Award[] {
  const leagues = Object.values(state.competitions)
    .filter((comp) => comp.type === 'league')
    .sort((a, b) => compareIds(a.id, b.id));

  const awards: Award[] = [];
  for (const league of leagues) {
    awards.push(...leagueAwards(state, league));
  }
  return awards;
}

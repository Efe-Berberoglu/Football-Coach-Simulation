/**
 * Youth intake: once a year per nation, on the nation's intake day. Thirty days before, the
 * academy staff preview the class (size and a 1-5 star quality); the class that arrives matches
 * the preview. Quality comes from the nation's youth rating, the club's youth facilities and its
 * youth staff (GDD "Youth and scouting").
 */

import { ageOn, seasonStart } from '../core/calendar';
import type { Rng } from '../core/rng';
import type { Club, GameState } from '../core/types';
import { createAcademyPlayer } from '../world/generate';
import { pushInbox } from './inbox';

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export const ACADEMY_SIZE = 8;
export const PREVIEW_DAYS = 30;
/** Each star above three adds this much to the class's peak ability, each below takes it away. */
export const STAR_BONUS = 2.5;

/** Best youth staff ability, 1..20 (10 when the club has none). */
function youthStaff(club: Club): number {
  const abilities = club.staff.filter((s) => s.role === 'youthScout' || s.role === 'coach').map((s) => s.ability);
  return abilities.length ? Math.max(...abilities) : 10;
}

/** Academy players still under 18 when next season starts: they stay on. */
function staying(state: GameState, club: Club): number {
  const next = seasonStart(state.seasonId + 1);
  return club.youthIds.filter((id) => {
    const p = state.players[id];
    return p !== undefined && ageOn(p.birthDate, next) < 18;
  }).length;
}

function rawQuality(state: GameState, club: Club): number {
  const rating = state.nations[club.nationId]?.youthRating ?? 13;
  return club.facilities.youth * 0.15 + rating * 0.12 + youthStaff(club) * 0.1;
}

/**
 * Quality without luck, centred on the world: the average club gets three stars, so intakes add
 * no talent to the world on average (the generator already set the overall level).
 */
export function expectedStars(state: GameState, club: Club): number {
  const clubs = Object.values(state.clubs);
  const mean = clubs.reduce((s, c) => s + rawQuality(state, c), 0) / Math.max(1, clubs.length);
  return 3 + rawQuality(state, club) - mean;
}

function intakeNations(state: GameState, date: number): string[] {
  return state.calendar.filter((e) => e.kind === 'youthIntake' && e.date === date && e.refId).map((e) => e.refId!);
}

/** Thirty days before a nation's intake: every club there gets its preview. */
export function previewIntakes(state: GameState, rng: Rng): void {
  const nations = new Set(intakeNations(state, state.date + PREVIEW_DAYS));
  if (!nations.size) return;
  const clubs = Object.values(state.clubs);
  const mean = clubs.reduce((s, c) => s + rawQuality(state, c), 0) / Math.max(1, clubs.length);
  for (const club of clubs) {
    if (!nations.has(club.nationId)) continue;
    const quality = Math.round(clamp(3 + rawQuality(state, club) - mean + rng.normal(0, 0.7), 1, 5));
    const count = Math.max(2, ACADEMY_SIZE - staying(state, club));
    club.intakePreview = { date: state.date + PREVIEW_DAYS, count, quality };
    if (club.id === state.manager.clubId) pushInbox(state, 'youth', 'youthPreview', { count, stars: '★'.repeat(quality) + '☆'.repeat(5 - quality) });
  }
}

/** The nation's intake day: the previewed classes arrive. */
export function runIntakes(state: GameState, rng: Rng): void {
  const nations = new Set(intakeNations(state, state.date));
  if (!nations.size) return;
  for (const club of Object.values(state.clubs)) {
    if (!nations.has(club.nationId)) continue;
    const preview = club.intakePreview ?? { date: state.date, count: Math.max(2, ACADEMY_SIZE - staying(state, club)), quality: 3 };
    delete club.intakePreview;
    const bonus = (preview.quality - 3) * STAR_BONUS;
    // Ages count from this season's start: 14-15 now is 15-16 when the next season begins, the same
    // cohort the old 1 July refill brought in, so players spend as long in the academy as before.
    for (let i = 0; i < preview.count; i++) createAcademyPlayer(state, club, rng.int(14, 15), rng, undefined, bonus);
    if (club.id === state.manager.clubId) pushInbox(state, 'youth', 'youthIntake', { count: preview.count });
  }
}

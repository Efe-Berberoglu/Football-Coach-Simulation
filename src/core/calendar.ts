/**
 * GameDate helpers. A GameDate is the number of whole days since 2000-01-01 (UTC).
 * Seasons run 1 July to 30 June; seasonId is the starting year.
 */

import type { GameDate, Lang } from './types';

const EPOCH_MS = Date.UTC(2000, 0, 1);
const DAY_MS = 86_400_000;

export function fromYMD(year: number, month: number, day: number): GameDate {
  return Math.round((Date.UTC(year, month - 1, day) - EPOCH_MS) / DAY_MS);
}

/** year * 10000 + month * 100 + day, by date: building a Date is slow and ages are worked out often. */
const ymdCache = new Map<GameDate, number>();

export function toYMD(date: GameDate): { year: number; month: number; day: number } {
  let packed = ymdCache.get(date);
  if (packed === undefined) {
    const d = new Date(EPOCH_MS + date * DAY_MS);
    packed = d.getUTCFullYear() * 10000 + (d.getUTCMonth() + 1) * 100 + d.getUTCDate();
    ymdCache.set(date, packed);
  }
  const year = Math.floor(packed / 10000);
  return { year, month: Math.floor(packed / 100) - year * 100, day: packed % 100 };
}

export function addDays(date: GameDate, days: number): GameDate {
  return date + days;
}

/** 0 = Monday ... 6 = Sunday. */
export function weekday(date: GameDate): number {
  // 2000-01-01 was a Saturday (index 5).
  return (((date + 5) % 7) + 7) % 7;
}

export function seasonOf(date: GameDate): number {
  const { year, month } = toYMD(date);
  return month >= 7 ? year : year - 1;
}

export function seasonStart(seasonId: number): GameDate {
  return fromYMD(seasonId, 7, 1);
}

export function seasonEnd(seasonId: number): GameDate {
  return fromYMD(seasonId + 1, 6, 30);
}

/** Age in whole years on `date`. */
export function ageOn(birthDate: GameDate, date: GameDate): number {
  const b = toYMD(birthDate);
  const d = toYMD(date);
  let age = d.year - b.year;
  if (d.month < b.month || (d.month === b.month && d.day < b.day)) age--;
  return age;
}

/** Next date on or after `date` that falls on `weekdayIndex` (0 = Monday). */
export function nextWeekday(date: GameDate, weekdayIndex: number): GameDate {
  const diff = (weekdayIndex - weekday(date) + 7) % 7;
  return date + diff;
}

export function formatDate(date: GameDate, lang: Lang): string {
  const { year, month, day } = toYMD(date);
  return new Intl.DateTimeFormat(lang === 'tr' ? 'tr-TR' : 'en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(year, month - 1, day)));
}

export function seasonLabel(seasonId: number): string {
  return `${seasonId}/${String((seasonId + 1) % 100).padStart(2, '0')}`;
}

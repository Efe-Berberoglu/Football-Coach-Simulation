/**
 * League standings computation, tiebreaking and lookup helpers.
 */

import type { Fixture, Id, LeagueRules, MatchSummary, TableRow } from '../core/types';

type Tiebreaker = LeagueRules['tiebreakers'][number];
type FormResult = TableRow['form'][number];

interface PlayedFixture {
  readonly fixture: Fixture;
  readonly result: MatchSummary;
}

interface MiniStats {
  points: number;
  gd: number;
}

const MAX_FORM_LENGTH = 5;

/** Lexicographical, locale-independent id comparison. */
function compareIds(a: Id, b: Id): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

/** Appends a match outcome to a club's rolling form list (newest last, max 5). */
function pushForm(form: FormResult[], outcome: FormResult): void {
  form.push(outcome);
  if (form.length > MAX_FORM_LENGTH) {
    form.shift();
  }
}

/** Splits a group of rows into sub-groups ordered by a descending numeric metric. */
function partitionDesc(
  group: TableRow[],
  metric: (row: TableRow) => number,
): TableRow[][] {
  if (group.length <= 1) return [group];

  const keyed = group.map((row) => ({ row, value: metric(row) }));
  keyed.sort((a, b) => b.value - a.value);

  const buckets: TableRow[][] = [];
  let current: TableRow[] = [];
  let currentVal: number | undefined;

  for (const item of keyed) {
    if (currentVal === undefined || item.value !== currentVal) {
      if (current.length > 0) buckets.push(current);
      current = [item.row];
      currentVal = item.value;
    } else {
      current.push(item.row);
    }
  }
  if (current.length > 0) buckets.push(current);
  return buckets;
}

/** Partitions a tied group using a head-to-head mini-table (points, then goal difference). */
function partitionH2h(
  group: TableRow[],
  played: readonly PlayedFixture[],
  rules: LeagueRules,
): TableRow[][] {
  if (group.length <= 1) return [group];

  const mini = new Map<Id, MiniStats>();
  for (const row of group) {
    mini.set(row.clubId, { points: 0, gd: 0 });
  }

  for (const { fixture, result } of played) {
    const home = mini.get(fixture.homeId);
    const away = mini.get(fixture.awayId);
    if (!home || !away) continue;

    const diff = result.homeGoals - result.awayGoals;
    home.gd += diff;
    away.gd -= diff;

    if (diff > 0) {
      home.points += rules.pointsWin;
    } else if (diff < 0) {
      away.points += rules.pointsWin;
    } else {
      home.points += rules.pointsDraw;
      away.points += rules.pointsDraw;
    }
  }

  const byPoints = partitionDesc(group, (row) => mini.get(row.clubId)?.points ?? 0);
  const buckets: TableRow[][] = [];
  for (const bucket of byPoints) {
    if (bucket.length <= 1) {
      buckets.push(bucket);
    } else {
      buckets.push(...partitionDesc(bucket, (row) => mini.get(row.clubId)?.gd ?? 0));
    }
  }
  return buckets;
}

/** Applies one tiebreaker stage across all currently tied groups. */
function applyTiebreaker(
  groups: TableRow[][],
  tiebreaker: Tiebreaker,
  played: readonly PlayedFixture[],
  rules: LeagueRules,
): TableRow[][] {
  const next: TableRow[][] = [];
  for (const group of groups) {
    if (group.length <= 1) {
      next.push(group);
      continue;
    }
    switch (tiebreaker) {
      case 'gd':
        next.push(...partitionDesc(group, (row) => row.gf - row.ga));
        break;
      case 'gf':
        next.push(...partitionDesc(group, (row) => row.gf));
        break;
      case 'wins':
        next.push(...partitionDesc(group, (row) => row.won));
        break;
      case 'h2h':
        next.push(...partitionH2h(group, played, rules));
        break;
      default: {
        const exhaustive: never = tiebreaker;
        throw new Error(`Unhandled tiebreaker: ${String(exhaustive)}`);
      }
    }
  }
  return next;
}

/** Creates a zeroed table row for a club. */
export function emptyRow(clubId: Id): TableRow {
  return {
    clubId,
    played: 0,
    won: 0,
    drawn: 0,
    lost: 0,
    gf: 0,
    ga: 0,
    points: 0,
    form: [],
  };
}

/**
 * Computes sorted league standings from completed fixtures between the given clubs.
 * Fixtures are processed in date then id order; ties break by points, `rules.tiebreakers`,
 * and finally clubId ascending.
 */
export function computeTable(
  clubIds: readonly Id[],
  fixtures: readonly Fixture[],
  rules: LeagueRules,
): TableRow[] {
  const rowsByClub = new Map<Id, TableRow>();
  for (const clubId of clubIds) {
    if (!rowsByClub.has(clubId)) {
      rowsByClub.set(clubId, emptyRow(clubId));
    }
  }
  if (rowsByClub.size === 0) return [];

  const played: PlayedFixture[] = [];
  for (const fixture of fixtures) {
    if (fixture.result === undefined) continue;
    if (fixture.homeId === fixture.awayId) continue;
    if (!rowsByClub.has(fixture.homeId) || !rowsByClub.has(fixture.awayId)) continue;
    played.push({ fixture, result: fixture.result });
  }

  played.sort(
    (a, b) => a.fixture.date - b.fixture.date || compareIds(a.fixture.id, b.fixture.id),
  );

  for (const { fixture, result } of played) {
    const home = rowsByClub.get(fixture.homeId);
    const away = rowsByClub.get(fixture.awayId);
    if (!home || !away) continue;

    home.played += 1;
    home.gf += result.homeGoals;
    home.ga += result.awayGoals;

    away.played += 1;
    away.gf += result.awayGoals;
    away.ga += result.homeGoals;

    if (result.homeGoals > result.awayGoals) {
      home.won += 1;
      home.points += rules.pointsWin;
      pushForm(home.form, 'W');
      away.lost += 1;
      pushForm(away.form, 'L');
    } else if (result.homeGoals < result.awayGoals) {
      away.won += 1;
      away.points += rules.pointsWin;
      pushForm(away.form, 'W');
      home.lost += 1;
      pushForm(home.form, 'L');
    } else {
      home.drawn += 1;
      home.points += rules.pointsDraw;
      pushForm(home.form, 'D');
      away.drawn += 1;
      away.points += rules.pointsDraw;
      pushForm(away.form, 'D');
    }
  }

  let groups = partitionDesc(Array.from(rowsByClub.values()), (row) => row.points);
  for (const tiebreaker of rules.tiebreakers) {
    groups = applyTiebreaker(groups, tiebreaker, played, rules);
  }

  const table: TableRow[] = [];
  for (const group of groups) {
    if (group.length > 1) {
      group.sort((a, b) => compareIds(a.clubId, b.clubId));
    }
    table.push(...group);
  }
  return table;
}

/** Returns a club's 1-based position in the table, or 0 if absent. */
export function positionOf(table: readonly TableRow[], clubId: Id): number {
  const index = table.findIndex((row) => row.clubId === clubId);
  return index === -1 ? 0 : index + 1;
}

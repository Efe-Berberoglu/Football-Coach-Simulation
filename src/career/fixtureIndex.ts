/**
 * Fixtures by date, so a day's matches are found without scanning the whole season.
 * The index belongs to one `state.fixtures` object (replaced every season) and is rebuilt when a
 * competition gains fixtures (cup draws). Fixture dates never change after scheduling.
 */
import type { Fixture, GameDate, GameState, Id } from '../core/types';

interface Index {
  readonly count: number;
  readonly byDate: Map<GameDate, Fixture[]>;
}

const indexes = new WeakMap<Record<Id, Fixture>, Index>();

function scheduledCount(state: GameState): number {
  let n = 0;
  for (const comp of Object.values(state.competitions)) n += comp.fixtureIds.length;
  return n;
}

/** Every fixture on `date`, in insertion order (the same order as `Object.values(state.fixtures)`). */
export function fixturesOn(state: GameState, date: GameDate): readonly Fixture[] {
  const count = scheduledCount(state);
  let index = indexes.get(state.fixtures);
  if (!index || index.count !== count) {
    const byDate = new Map<GameDate, Fixture[]>();
    for (const f of Object.values(state.fixtures)) {
      const list = byDate.get(f.date);
      if (list) list.push(f);
      else byDate.set(f.date, [f]);
    }
    index = { count, byDate };
    indexes.set(state.fixtures, index);
  }
  return index.byDate.get(date) ?? [];
}

/** Simple synthetic squads for engine tests; real worlds come from world/generate. */
import { Rng } from '../../src/core/rng';
import type { AttributeKey, Attributes, MatchContext, Player, Position, Tactics, TeamSheet } from '../../src/core/types';
import { pickLineup } from '../../src/engine/lineup';
import { defaultWorldConfig, worldGenerator } from '../../src/world/generate';

export const ATTRIBUTE_KEYS = (
  'finishing longShots passing vision crossing dribbling firstTouch heading tackling marking setPieces ' +
  'composure reactions interceptions offTheBall aggression shotPower volleys penalties longPassing curve balance slidingTackle ' +
  'pace acceleration stamina strength agility jumping ' +
  'gkReflexes gkHandling gkPositioning gkDiving gkKicking'
).split(' ') as AttributeKey[];

const SQUAD = 'GK GK GK CB CB CB CB CB LB LB RB RB DM DM CM CM CM CM AM LW RW LM ST ST ST'.split(' ') as Position[];

export const TACTICS: Tactics = {
  formation: '4-3-3', mentality: 3, pressing: 3, tempo: 3, width: 3, directness: 3, defensiveLine: 3,
};

export function makePlayer(id: string, position: Position, level: number, rng: Rng): Player {
  const attributes = Object.fromEntries(ATTRIBUTE_KEYS.map((k) => {
    const goalkeeping = k.startsWith('gk');
    const base = goalkeeping === (position === 'GK') || (position === 'GK' && 'composure reactions agility jumping stamina'.includes(k)) ? level : goalkeeping ? 8 : 25;
    return [k, rng.normalInt(base, 4, 1, 99)];
  })) as unknown as Attributes;
  return {
    id, firstName: 'T', lastName: id, nationId: 'n_1', birthDate: 0, heightCm: 180, foot: 'R',
    positions: { [position]: 20 }, primaryPosition: position, attributes, weakFoot: 3, skillMoves: 3, potential: level,
    personality: { professionalism: 11, ambition: 11, loyalty: 11, temperament: 11, consistency: 11, bigMatch: 11, injuryProneness: 10 },
    condition: { fitness: 100, sharpness: 80, morale: 50, form: 0, suspendedMatches: 0, yellowCards: 0 },
    value: 0, reputation: 50, seasonStats: {}, history: [], promises: [],
  };
}

/** `level` is the starters' average; backups are 6 lower. */
export function makeTeam(clubId: string, level: number, rng: Rng, tactics: Partial<Tactics> = {}): TeamSheet {
  const seen = new Map<Position, number>();
  const players = SQUAD.map((pos, i) => {
    const rank = seen.get(pos) ?? 0;
    seen.set(pos, rank + 1);
    return makePlayer(`${clubId}_${i}`, pos, level - (rank > 1 ? 6 : 0), rng);
  });
  return {
    clubId, morale: 50,
    lineup: pickLineup(players, { ...TACTICS, ...tactics }),
    players: Object.fromEntries(players.map((p) => [p.id, p])),
  };
}

/**
 * Match-ready sheets of a 20-club top division in a generated world (the calibration targets are for
 * 38-game seasons). Since M4.1 that is England's; before it was the main nation's, also 20 clubs.
 */
export function generatedDivision(seed: number): TeamSheet[] {
  const state = worldGenerator.generate(defaultWorldConfig({ seed, lang: 'en', managerName: 'T' }));
  const nation = Object.values(state.nations).find((n) => n.code === 'ENG')!;
  const league = Object.values(state.competitions).find((c) => c.type === 'league' && c.nationId === nation.id && c.tier === 1)!;
  return league.clubIds.map((id) => {
    const club = state.clubs[id]!;
    const players = club.squadIds.map((p) => state.players[p]!);
    return { clubId: id, morale: 60, lineup: pickLineup(players, club.tactics), players: Object.fromEntries(players.map((p) => [p.id, p])) };
  });
}

export function context(home: TeamSheet, away: TeamSheet, extra: Partial<MatchContext> = {}): MatchContext {
  return { fixtureId: 'f_1', date: 10_000, competitionId: 'k_1', home, away, importance: 0.5, ...extra };
}

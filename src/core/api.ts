/**
 * Module boundaries. Each workstream implements one interface; the others code against it.
 * Game state lives in a Web Worker and is mutated in place by career functions.
 * The UI never mutates state: it sends Commands and reads query results.
 */

import type { Rng } from './rng';
import type {
  Command,
  GameDate,
  GameState,
  Id,
  Lang,
  MatchContext,
  MatchEvent,
  MatchReport,
  Msg,
  Player,
  Position,
  Side,
  Tactics,
} from './types';

// ---------------------------------------------------------------- world (W1)

export interface NationConfig {
  name: string;
  /** Stable country code, kept on the Nation. */
  code?: string;
  namePool: string;
  reputation: number;
  youthRating: number;
  /** Number of league tiers; 0 = nation only supplies players (no leagues). */
  divisions: number;
  clubsPerDivision: number;
  /** Clubs per tier, top first; overrides clubsPerDivision where given. */
  divisionSizes?: number[];
  /** Clubs promoted and relegated between adjacent tiers. */
  moves?: number;
  /** League meetings per season (1 for very large leagues). */
  meetings?: 1 | 2;
  domesticCup: boolean;
}

export interface WorldConfig {
  seed: number;
  startSeason: number;
  lang: Lang;
  managerName: string;
  nations: NationConfig[];
  /** Adds a continental cup for the top clubs of each nation. */
  continentalCup: boolean;
}

export interface WorldGenerator {
  /**
   * Builds a complete, season-ready world: clubs with full squads and youth,
   * staff, finances, fixtures for the first season, free agents and a calendar.
   * manager.clubId stays undefined until Career.startCareer.
   */
  generate(config: WorldConfig): GameState;
}

// ---------------------------------------------------------------- ratings (shared, W2 owns)

export interface Ratings {
  /** 1..99 overall at a position (defaults to the primary position). */
  overall(player: Player, position?: Position): number;
  /** Best positions by overall, best first. */
  bestPositions(player: Player, count?: number): Position[];
}

// ---------------------------------------------------------------- engine (W2)

export interface LiveMatch {
  readonly minute: number;
  readonly finished: boolean;
  readonly score: [number, number];
  /** Advances up to `minutes`, or stops at the next key event when asked. Returns new events. */
  step(minutes: number, opts?: { stopAtKeyEvent?: boolean }): MatchEvent[];
  /** False when not allowed (no subs left, player sent off, unknown id...). */
  substitute(side: Side, outId: Id, inId: Id): boolean;
  setTactics(side: Side, tactics: Partial<Tactics>): void;
  /** Valid at any time; final once `finished`. */
  report(): MatchReport;
}

export interface MatchEngine {
  /** Detailed simulation with a full event log (the user's matches, or "watch match"). */
  simulate(ctx: MatchContext, rng: Rng): MatchReport;
  /** Interactive version of the same engine, for the live match screen. */
  start(ctx: MatchContext, rng: Rng): LiveMatch;
}

export interface QuickSim {
  /**
   * Fast result for fixtures the user does not watch. Must match the detailed engine's
   * statistics (see docs/CALIBRATION.md). Produces scorers, cards, injuries and ratings,
   * but only key events.
   */
  simulate(ctx: MatchContext, rng: Rng): MatchReport;
}

// ---------------------------------------------------------------- career (W3)

export type StopKind =
  | 'userMatch' | 'decision' | 'transferEvent' | 'seasonEnd' | 'sacked' | 'jobOffer' | 'news' | 'none';

export interface AdvanceResult {
  from: GameDate;
  to: GameDate;
  stop: { kind: StopKind; refId?: Id };
  newInboxIds: Id[];
  playedFixtureIds: Id[];
}

export interface CommandResult {
  ok: boolean;
  error?: Msg;
  newInboxIds?: Id[];
}

export interface Career {
  /** Assigns the user to a club, sets board objectives, budgets and a default lineup. */
  startCareer(state: GameState, clubId: Id, difficulty?: GameState['settings']['difficulty']): void;
  /** Applies a user command. Never throws for invalid input: returns ok=false with a reason. */
  apply(state: GameState, cmd: Command): CommandResult;
  /**
   * Moves time forward day by day: AI fixtures (QuickSim), AI transfers, training,
   * development, injuries, finances, board, youth and news. Stops when the user must act.
   */
  advance(state: GameState, until: 'nextStop' | 'nextDay' | 'nextMatch'): AdvanceResult;
  /** Builds the context for one of the user's fixtures (both team sheets). */
  matchContext(state: GameState, fixtureId: Id): MatchContext;
  /** Records a user match played on the live screen, then continues the matchday. */
  recordUserMatch(state: GameState, fixtureId: Id, report: MatchReport): void;
}

// ---------------------------------------------------------------- save (lead)

export interface SaveMeta {
  slot: string;
  /** Real-world time, epoch milliseconds. */
  savedAt: number;
  managerName: string;
  clubName: string;
  date: GameDate;
  seasonId: number;
  schemaVersion: number;
}

export interface SaveStore {
  list(): Promise<SaveMeta[]>;
  save(slot: string, state: GameState): Promise<SaveMeta>;
  load(slot: string): Promise<GameState>;
  remove(slot: string): Promise<void>;
  /** Compressed JSON file the player can back up, share or edit. */
  exportFile(state: GameState): Promise<Blob>;
  importFile(file: Blob): Promise<GameState>;
}

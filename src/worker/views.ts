/**
 * What the screens see. Plain view models and the API between the UI and the worker.
 * Screens import only this file, core/types, engine/formations, engine/roles and ui/*.
 */

import type { AdvanceResult, CommandResult, SaveMeta } from '../core/api';
import type {
  Attributes, BadgeSpec, BoardObjective, Command, CompetitionType, ExplanationItem, Foot, GameDate, GameSettings, Id,
  Injury, InboxItem, Lang, Lineup, MatchEvent, PlayerSeasonRecord, PlayerStatLine, Position, Side, SquadRole, TableRow,
  Tactics, TeamMatchStats,
} from '../core/types';

import type { ContractOffer, Msg, TransferOffer } from '../core/types';
import type { AbilityId } from '../engine/abilities';
import type { HeadlineKey } from '../engine/ratings';

export interface ClubRef {
  id: Id;
  name: string;
  shortName: string;
  abbr: string;
  colors: { primary: string; secondary: string };
  badge: BadgeSpec;
}

export interface FixtureView {
  id: Id;
  date: GameDate;
  competitionId: Id;
  competition: string;
  type: CompetitionType;
  /** 0-based league matchday; cups also have roundKey, an i18n key such as "cup.final". */
  round: number;
  roundKey?: string;
  home: ClubRef;
  away: ClubRef;
  /** Set once played. */
  score?: [number, number];
  aet?: boolean;
  shootout?: { home: number; away: number };
  /** The user's result, when the user's club played. */
  outcome?: 'W' | 'D' | 'L';
  /** The user's side, when the user's club is involved. */
  userSide?: Side;
}

/** What the staff think of a player. Opinions, not facts: the true ceiling never leaves the worker. */
export interface StaffReport {
  /** 0.5..5 stars compared with the user's squad; 3 = an average first-team player. */
  ability: number;
  /** Lowest and highest likely ceiling in stars. Wider for young players, other clubs' players and weak staff. */
  potential: [number, number];
  confidence: 'low' | 'medium' | 'high';
}

/** A rough reading of the hidden personality, for the user's own players. */
export type Character = 'model' | 'driven' | 'ambitious' | 'loyal' | 'casual' | 'temperamental' | 'balanced';

export interface PlayerRow {
  id: Id;
  name: string;
  position: Position;
  /** Other positions the player knows, best first. */
  otherPositions: Position[];
  age: number;
  nation: string;
  overall: number;
  report: StaffReport;
  value: number;
  wage: number;
  /** Undefined for free agents. */
  contractEnd?: GameDate;
  role?: SquadRole;
  fitness: number;
  sharpness: number;
  morale: number;
  /** Average of recent ratings, 0 = none. */
  form: number;
  injury?: Injury;
  suspendedMatches: number;
  youth: boolean;
  /** All competitions this season. */
  season: PlayerStatLine;
}

/** Why a player feels as he does, for the user's own players. */
export interface MoodView {
  /** Where morale is heading. */
  target: number;
  /** Key under morale.reason.*, most negative first. */
  reasons: { key: string; delta: number; params?: Record<string, string | number> }[];
  /** Percent of the last ten matches' minutes, and what his role expects. */
  minutesShare?: number;
  expectedShare?: number;
  promise?: { due: GameDate; expected: number };
  transferRequest: boolean;
  /** When the next talk is possible, or null if now. */
  nextTalk: GameDate | null;
}

export interface PlayerView extends PlayerRow {
  /** Only for the user's own players. */
  mood?: MoodView;
  /** Six summary scores, 1..99. */
  headline: { key: HeadlineKey; value: number }[];
  /** 1..5 stars. */
  weakFoot: number;
  skillMoves: number;
  abilities: AbilityId[];
  character?: Character;
  club?: ClubRef;
  isOwn: boolean;
  birthDate: GameDate;
  heightCm: number;
  foot: Foot;
  attributes: Attributes;
  /** Today's effect on the rating as shares, e.g. -0.06 = 6 % weaker. */
  conditionEffects: { form: number; morale: number; energy: number; sharpness: number };
  /** Weekly wage the player would ask for in his current role (own players only). */
  wageDemand?: number;
  history: (PlayerSeasonRecord & { club: string; competition: string })[];
}

export interface TableView {
  competitionId: Id;
  name: string;
  tier: number;
  rows: (TableRow & { club: ClubRef; isUser: boolean; zone?: 'promotion' | 'relegation' | 'champion' })[];
}

export interface CompetitionRef {
  id: Id;
  name: string;
  type: CompetitionType;
  nation: string;
  isUser: boolean;
}

export interface SquadView {
  players: PlayerRow[];
  youth: PlayerRow[];
  wageTotal: number;
  wageBudget: number;
}

export interface LineupView {
  lineup: Lineup;
  /** Reason key ("error.…") per player who cannot play in the next match. */
  unavailable: Record<Id, 'injured' | 'suspended'>;
  /** Rating of each starter in his slot, by slot id. */
  slotRatings: Record<string, number>;
  average: number;
  /** Risks in this line-up and its tactics; key under tactic.warn.* */
  warnings: { key: string; params?: Record<string, string | number> }[];
}

export interface MatchPlayerLine {
  id: Id;
  name: string;
  position: Position;
  minutes: number;
  rating: number;
  goals: number;
  assists: number;
  yellow: boolean;
  red: boolean;
  starter: boolean;
}

export interface MatchView {
  fixture: FixtureView;
  attendance: number;
  stadium: string;
  stats: { home: TeamMatchStats; away: TeamMatchStats };
  events: (MatchEvent & { player?: string; otherPlayer?: string })[];
  home: MatchPlayerLine[];
  away: MatchPlayerLine[];
  manOfTheMatch?: Id;
  explanation: ExplanationItem[];
}

/** An event with names and, for most types, a line of commentary in `text`. */
export type LiveEvent = MatchEvent & { player?: string; otherPlayer?: string };

export interface LivePlayerView {
  id: Id;
  name: string;
  /** Formation slot; its place on the pitch is in engine/formations. */
  slot: string;
  position: Position;
  /** 20..100, falls during the match. */
  energy: number;
  booked: boolean;
  /** Rating in this position right now, tiredness included. */
  rating: number;
}

export interface LiveTeamView {
  players: LivePlayerView[];
  bench: { id: Id; name: string; position: Position; energy: number; rating: number }[];
  tactics: Tactics;
  subsLeft: number;
  /** Breaks in play left for substitutions; changes at half-time are free. */
  windowsLeft: number;
  /** The assistant makes substitutions on his own. */
  assistant: boolean;
}

export interface LiveMatchView {
  fixture: FixtureView;
  userSide: Side;
  /** Minutes played: 0 before kick-off, 45 at half-time, 90 or 120 at the end. */
  minute: number;
  finished: boolean;
  score: [number, number];
  shootout?: { home: number; away: number };
  stats: { home: TeamMatchStats; away: TeamMatchStats };
  home: LiveTeamView;
  away: LiveTeamView;
}

export interface LiveStep {
  /** New events of this step in order; `openLive` returns all events so far. x and y are 0..100 from the home side's view. */
  events: LiveEvent[];
  match: LiveMatchView;
}

export interface HomeView {
  date: GameDate;
  seasonId: number;
  managerName: string;
  club: ClubRef;
  league: { id: Id; name: string };
  position: number;
  clubCount: number;
  boardConfidence: number;
  objectives: BoardObjective[];
  /** The next unplayed match; isToday means "Continue" waits for it. */
  next?: FixtureView & { isToday: boolean };
  /** Newest first, up to 5. */
  recent: FixtureView[];
  /** Table rows around the user's club, up to 5. */
  tableExcerpt: TableView['rows'];
  inbox: InboxItem[];
  unread: number;
  alerts: { injured: number; suspended: number; tired: number; expiring: number };
  transferWindow: 'summer' | 'winter' | null;
  settings: GameSettings;
}

export interface ClubChoice {
  club: ClubRef;
  leagueId: Id;
  league: string;
  tier: number;
  nation: string;
  reputation: number;
  squadRating: number;
  transferBudget: number;
  wageBudget: number;
  stadium: string;
  capacity: number;
  /** The head coach the user replaces (M4.5). */
  managerName?: string;
  /** League position the board will ask for. */
  expectedPosition: number;
}

export interface SeasonSummary {
  seasonId: number;
  league: string;
  position: number;
  champions: { competition: string; club: ClubRef; isUser: boolean }[];
  /** Awards of the league the user played in, without the team of the season. */
  awards: { key: string; player: string; club: string; value?: number }[];
}

/** Implemented by the worker. Every method is asynchronous for the UI (Comlink). */
// ---------------------------------------------------------------- transfers

export interface TransferFilter {
  group?: 'GK' | 'CB' | 'LB' | 'RB' | 'MID' | 'AM' | 'ST';
  minAge?: number;
  maxAge?: number;
  minOverall?: number;
  maxValue?: number;
  freeOnly?: boolean;
  text?: string;
}

export interface TransferTarget extends PlayerRow {
  club?: ClubRef;
  /** Market value and what the owning club asks; 0 for a free agent. */
  value: number;
  asking: number;
  /** 0..100: how keen the player is on the user's club, at the role his rating earns him there. */
  interest: number;
  listed: boolean;
  shortlisted: boolean;
  scouted: 'no' | 'pending' | 'yes';
  /** In the last half year of his contract: he can sign for next season without a fee. */
  preContract?: boolean;
}

export interface OfferView {
  id: Id;
  /** 'out': the user bids; 'in': another club bids for the user's player. */
  direction: 'in' | 'out';
  playerId: Id;
  player: PlayerRow;
  /** The other club; missing for a free agent. */
  club?: ClubRef;
  fee: number;
  installments: number;
  /** Sell-on share offered to the selling club, in percent. */
  sellOnPct?: number;
  /** Talk round this offer belongs to (1 = first offer). */
  round: number;
  status: TransferOffer['status'];
  counterFee?: number;
  reason?: Msg;
  contract?: ContractOffer;
  preContract?: boolean;
  date: GameDate;
  expires: GameDate;
}

export interface TransferHubView {
  window: 'summer' | 'winter' | null;
  budget: number;
  /** Weekly wages still free under the wage budget. */
  wageRoom: number;
  shortlist: TransferTarget[];
  outgoing: OfferView[];
  incoming: OfferView[];
  /** The user's players on the transfer list. */
  listed: TransferTarget[];
  recent: { date: GameDate; playerId: Id; player: string; fee: number; from?: ClubRef; to: ClubRef }[];
  scouts: { id: Id; name: string; ability: number; busyUntil?: GameDate }[];
}

export interface TransferTalkView {
  target: TransferTarget;
  /** The role his rating would earn him in the user's squad. */
  naturalRole: SquadRole;
  interest: { score: number; factors: { key: string; value: number }[] };
  minInterest: number;
  /** Weekly wage he asks for per promised role. */
  demands: Record<SquadRole, number>;
  window: 'summer' | 'winter' | null;
  budget: number;
  wageRoom: number;
  balance: number;
  canBid: boolean;
  /** Contract talks are open: free agent, the clubs agreed, or a pre-contract. */
  canTalk: boolean;
  isFree: boolean;
  scoutedReport: boolean;
  squadInGroup: number;
  groupWant: number;
  /** The latest bid or contract offer for him. */
  offer?: OfferView;
  /** Offers allowed before the other side ends talks (difficulty, M4.3). */
  maxRounds: number;
  /** Largest sell-on share a bid may offer, in percent. */
  maxSellOn: number;
  /** Goals a season his position expects, to show what a goal bonus costs. */
  expectedGoals: number;
}

export interface GameApi {
  /** Generates a world and returns the clubs to choose from. */
  newGame(input: { seed: number; lang: Lang; managerName: string }): ClubChoice[];
  /** Difficulty is chosen with the club (M4.2); normal when missing. */
  chooseClub(clubId: Id, difficulty?: GameSettings['difficulty']): Promise<void>;
  hasGame(): boolean;

  home(): HomeView;
  squad(): SquadView;
  lineup(): LineupView;
  player(id: Id): PlayerView | null;
  competitions(): CompetitionRef[];
  table(competitionId: Id): TableView | null;
  /** The user's fixtures, or all fixtures of a competition, by date. */
  fixtures(competitionId?: Id): FixtureView[];
  /** Full report of one of the user's last 10 matches; null when it is no longer stored. */
  match(fixtureId: Id): MatchView | null;
  inbox(): InboxItem[];
  seasonSummary(seasonId: number): SeasonSummary | null;
  transferSearch(filter: TransferFilter): TransferTarget[];
  transferHub(): TransferHubView;
  /** Talks with another club's player or a free agent; null for the user's own players. */
  transferTalk(playerId: Id): TransferTalkView | null;
  clubOffice(): ClubOfficeView;
  youth(): YouthView;

  apply(cmd: Command): CommandResult;
  /** Moves time forward. Autosaves after matchdays. */
  advance(until: 'nextStop' | 'nextDay' | 'nextMatch'): Promise<AdvanceResult>;
  /** Plays the user's match of today with the quick engine and returns the report. */
  playMatch(fixtureId: Id): Promise<MatchView>;
  /** Starts today's match with the detailed engine, or returns to it when it is already running. */
  openLive(fixtureId: Id): LiveStep;
  /** Plays up to `minutes` more minutes. */
  stepLive(minutes: number): LiveStep;
  /** null when the substitution is not allowed. */
  substituteLive(outId: Id, inId: Id): LiveStep | null;
  /** Changes tactics for this match only. */
  setLiveTactics(change: Partial<Tactics>): LiveStep;
  setLiveAssistant(on: boolean): LiveStep;
  /** Plays what is left of the match, records the result and returns the report. */
  finishLive(): Promise<MatchView>;
  markAllRead(): void;
  updateSettings(change: Partial<GameSettings>): GameSettings;

  listSaves(): Promise<SaveMeta[]>;
  save(slot: string): Promise<SaveMeta>;
  load(slot: string): Promise<void>;
  removeSave(slot: string): Promise<void>;
  exportSave(): Promise<Blob>;
  importSave(file: Blob): Promise<void>;
}

/** The club office: money, the board and job offers. Club parts are null without a club. */
export interface ClubOfficeView {
  club: { id: Id; name: string; reputation: number } | null;
  /** Key under board.identity.* */
  identity: 'selling' | 'academy' | 'ambitious' | 'stable' | 'fallenGiant' | null;
  finances: {
    balance: number;
    transferBudget: number;
    wageBudget: number;
    /** Weekly player wages now. */
    wageBill: number;
    /** Highest wage budget the board allows (70 % of expected revenue, weekly). */
    wageCap: number;
    /** Lowest wage budget the user may set: the wage bill, or the cap when wages are over it. */
    wageMin: number;
    staffWages: number;
    runningCost: number;
    ticketPrice: number;
    fairTicketPrice: number;
    /** Expected revenue this season by source. */
    revenue: { gate: number; tv: number; prize: number; sponsor: number; merch: number; total: number };
    /** This season's money so far by ledger kind (key under ledger.*), income positive. */
    season: { kind: string; amount: number }[];
    forecast: { seasonId: number; revenue: number; costs: number; balance: number }[];
  } | null;
  board: {
    confidence: number;
    warned: boolean;
    patience: 'patient' | 'normal' | 'strict';
    /** Reason key under board.reason.*, with its change this season. */
    reasons: { reason: string; delta: number }[];
    objectives: BoardObjective[];
  } | null;
  jobOffers: { clubId: Id; name: string; reputation: number; league: string; until: GameDate }[];
}

/** The academy: its players with staff reports, and the next intake. */
export interface YouthView {
  players: PlayerRow[];
  /** Staff preview of the coming class, once it is 30 days away. */
  preview: { date: GameDate; count: number; quality: number } | null;
  /** The nation's next intake day. */
  nextIntake: GameDate | null;
  /** Academy size the intake refills to. */
  size: number;
}
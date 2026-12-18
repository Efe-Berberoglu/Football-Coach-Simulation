/**
 * Teknik Direktör: shared domain contracts (schema v1).
 *
 * Owned by the lead. Workers may ADD optional fields freely; renaming or removing
 * anything needs the lead's OK, because every module (world, engine, career, save, ui)
 * depends on these shapes. Pure data only: no classes, no functions, JSON-serializable.
 *
 * Conventions
 * - Ids are strings with a type prefix: "n_" nation, "c_" club, "p_" player, "s_" staff,
 *   "k_" competition, "f_" fixture, "o_" offer, "m_" inbox message.
 * - GameDate = whole days since 2000-01-01 (see calendar.ts). Seasons start on 1 July;
 *   seasonId is the start year (2026 = 2026/27).
 * - Visible attributes are 1..99. Hidden personality values are 1..20.
 * - Money is a whole number in the game's single currency. Wages are per week.
 * - All player-facing text is an i18n key + params; never store translated strings.
 */

export const SCHEMA_VERSION = 2;

export type Id = string;
export type GameDate = number;
export type Lang = 'tr' | 'en';
export type Side = 'home' | 'away';

/** i18n message: `key` resolves in ui/i18n/{tr,en}.json, `params` fill {placeholders}. */
export interface Msg {
  key: string;
  params?: Record<string, string | number>;
}

// ---------------------------------------------------------------- players

export type Foot = 'L' | 'R' | 'B';

export type Position =
  | 'GK'
  | 'CB' | 'LB' | 'RB' | 'LWB' | 'RWB'
  | 'DM' | 'CM' | 'AM' | 'LM' | 'RM'
  | 'LW' | 'RW' | 'ST';

/** All 1..99. Six headline scores are built from them, see `headline` in engine/ratings. */
export interface Attributes {
  // pace
  acceleration: number;
  pace: number;
  // shooting
  offTheBall: number;
  finishing: number;
  shotPower: number;
  longShots: number;
  volleys: number;
  penalties: number;
  // passing
  vision: number;
  crossing: number;
  setPieces: number;
  passing: number;
  longPassing: number;
  curve: number;
  // ball control
  agility: number;
  balance: number;
  reactions: number;
  firstTouch: number;
  dribbling: number;
  composure: number;
  // defending
  interceptions: number;
  heading: number;
  marking: number;
  tackling: number;
  slidingTackle: number;
  // physical
  jumping: number;
  stamina: number;
  strength: number;
  aggression: number;
  // goalkeeping (outfield players have low values)
  gkDiving: number;
  gkHandling: number;
  gkKicking: number;
  gkReflexes: number;
  gkPositioning: number;
}
export type AttributeKey = keyof Attributes;

/** Hidden 1..20 values. Revealed only approximately, through scouting and staff reports. */
export interface Personality {
  professionalism: number;
  ambition: number;
  loyalty: number;
  temperament: number;
  consistency: number;
  bigMatch: number;
  injuryProneness: number;
}

export type SquadRole = 'star' | 'important' | 'rotation' | 'backup' | 'prospect';

export interface LoanInfo {
  parentClubId: Id;
  endDate: GameDate;
  /** Share of the wage paid by the loaning club, 0..100. */
  wageSharePct: number;
  optionToBuy?: number;
  obligationToBuy?: boolean;
}

export interface Contract {
  clubId: Id;
  wage: number;
  startDate: GameDate;
  endDate: GameDate;
  role: SquadRole;
  releaseClause?: number;
  signingBonus?: number;
  goalBonus?: number;
  loan?: LoanInfo;
}

export type InjurySeverity = 'minor' | 'moderate' | 'major';

export interface Injury {
  /** i18n key, e.g. "injury.hamstring". */
  type: string;
  startDate: GameDate;
  returnDate: GameDate;
  severity: InjurySeverity;
}

export interface PlayerCondition {
  /** Energy right now, 0..100. Drops in matches, recovers daily. */
  fitness: number;
  /** Match sharpness, 0..100. Rises with minutes played, decays when unused. */
  sharpness: number;
  /** 0..100; 50 is neutral. */
  morale: number;
  /** Rolling average of recent match ratings (0..10); 0 means no recent matches. */
  form: number;
  injury?: Injury;
  suspendedMatches: number;
  /** Yellow cards accumulated toward a ban in the current competition window. */
  yellowCards: number;
}

export interface PlayerStatLine {
  apps: number;
  starts: number;
  minutes: number;
  goals: number;
  assists: number;
  yellow: number;
  red: number;
  cleanSheets: number;
  /** Sum of match ratings; average = ratingSum / apps. */
  ratingSum: number;
  xg: number;
  shots: number;
}

export interface PlayerSeasonRecord {
  seasonId: number;
  clubId: Id;
  competitionId: Id;
  line: PlayerStatLine;
}

export interface Promise_ {
  kind: 'playingTime' | 'newContract' | 'transferAllowed' | 'signReinforcement';
  madeDate: GameDate;
  dueDate: GameDate;
  status: 'open' | 'kept' | 'broken';
}

export interface Player {
  id: Id;
  firstName: string;
  lastName: string;
  knownAs?: string;
  nationId: Id;
  birthDate: GameDate;
  heightCm: number;
  foot: Foot;
  /** Familiarity 1..20 per position; 20 = natural. Must include primaryPosition. */
  positions: Partial<Record<Position, number>>;
  primaryPosition: Position;
  attributes: Attributes;
  /** 1..5: how well he shoots with his weaker foot. */
  weakFoot: number;
  /** 1..5: how good he is at beating opponents on the ball. */
  skillMoves: number;
  /** Hidden ceiling for current ability, 1..99. */
  potential: number;
  personality: Personality;
  /** Undefined = free agent. */
  contract?: Contract;
  condition: PlayerCondition;
  /** Cached market value; recomputed by career/valuation. */
  value: number;
  /** 1..100 */
  reputation: number;
  /** Current-season stats keyed by competition id. */
  seasonStats: Record<Id, PlayerStatLine>;
  /** A former club's share of the next sale fee, in percent (M4.3). */
  sellOn?: { clubId: Id; pct: number };
  history: PlayerSeasonRecord[];
  promises: Promise_[];
  /** True while in a club's academy (not first-team registered). */
  youth?: boolean;
  retired?: boolean;
  /** Optional sparse log for development charts. */
  ovrLog?: { date: GameDate; ovr: number }[];
  /** User's players: minutes in the club's last 10 matches, newest last (0 = unused). */
  recentMinutes?: number[];
  /** Short-lived morale effects from talks and events. */
  moodNotes?: { key: string; delta: number; until: GameDate }[];
  /** An open promise from the manager. */
  promise?: { kind: 'playingTime'; made: GameDate; due: GameDate; expected: number };
  /** Last time the manager talked to him. */
  lastTalk?: GameDate;
  /** Since when morale has been low; cleared when it recovers. */
  lowMoraleSince?: GameDate;
  /** When he asked to leave. */
  transferRequest?: GameDate;
}

// ---------------------------------------------------------------- clubs and staff

export type StaffRole = 'assistant' | 'coach' | 'scout' | 'youthScout' | 'physio';

export interface StaffMember {
  id: Id;
  name: string;
  role: StaffRole;
  /** 1..20 */
  ability: number;
  wage: number;
  /** Nations a scout knows well; widens what they can assess accurately. */
  knowledgeNationIds?: Id[];
  assignment?: ScoutAssignment;
}

export interface ScoutAssignment {
  kind: 'player' | 'nation' | 'competition';
  targetId: Id;
  until: GameDate;
}

export type LedgerKind =
  | 'gate' | 'tv' | 'prize' | 'sponsor' | 'merch'
  | 'transferIn' | 'transferOut' | 'wages' | 'staffWages' | 'bonus'
  | 'facilities' | 'other';

export interface LedgerEntry {
  date: GameDate;
  kind: LedgerKind;
  /** Positive = income, negative = expense. */
  amount: number;
  note?: Msg;
}

export interface ClubFinances {
  balance: number;
  transferBudget: number;
  /** Weekly wage budget for the whole squad. */
  wageBudget: number;
  ticketPrice: number;
  sponsorPerSeason: number;
  /** Current season only; previous seasons are summarized in history. */
  ledger: LedgerEntry[];
}

export interface BadgeSpec {
  shape: 'shield' | 'circle' | 'diamond' | 'crest';
  pattern: 'plain' | 'stripes' | 'halves' | 'sash' | 'quarters';
  /** Name of a built-in, original icon (star, tower, wave, eagle-abstract...). */
  symbol: string;
}

export interface ClubSeasonRecord {
  seasonId: number;
  competitionId: Id;
  position: number;
  points: number;
  trophies: Id[];
}

export interface Club {
  id: Id;
  name: string;
  shortName: string;
  /** 3 letters, unique within the world. */
  abbr: string;
  nationId: Id;
  city: string;
  founded: number;
  colors: { primary: string; secondary: string };
  badge: BadgeSpec;
  /** 1..100 */
  reputation: number;
  stadium: { name: string; capacity: number };
  /** 1..20 */
  facilities: { training: number; youth: number };
  finances: ClubFinances;
  /** First-team registered players (contracted or on loan in). */
  squadIds: Id[];
  youthIds: Id[];
  /** The academy staff's look at the next intake: class size and 1-5 stars. */
  intakePreview?: { date: GameDate; count: number; quality: number };
  staff: StaffMember[];
  /** Current domestic league. */
  leagueId: Id;
  /** AI default; the user's club uses the manager's saved tactics/lineup. */
  tactics: Tactics;
  aiProfile: { transferStyle: 'youth' | 'balanced' | 'winNow'; patience: number };
  history: ClubSeasonRecord[];
  /** Head coach of an AI club, for display (M4.5). */
  managerName?: string;
}

// ---------------------------------------------------------------- nations and competitions

export interface Nation {
  id: Id;
  name: string;
  /** Stable country code (e.g. ENG), the same in every language; used by local data packs. */
  code?: string;
  /** Key of the fictional name pool used for players born here (world/names). */
  namePool: string;
  /** 1..100 football reputation. */
  reputation: number;
  /** 1..20 quality of youth intakes. */
  youthRating: number;
  /** Day of the year (0..364, from 1 July) when academies receive intakes. */
  youthIntakeDay: number;
}

export interface LeagueRules {
  kind: 'league';
  /** Times each pair meets (2 = home and away). */
  meetings: 1 | 2;
  pointsWin: number;
  pointsDraw: number;
  tiebreakers: ('gd' | 'gf' | 'h2h' | 'wins')[];
  promotion?: { toCompetitionId: Id; count: number };
  relegation?: { toCompetitionId: Id; count: number };
  prizeMoneyByPosition: number[];
  tvMoneyPerClub: number;
  /** Max players a club may register for this competition. */
  squadLimit: number;
}

export interface CupRules {
  kind: 'cup';
  legs: 1 | 2;
  extraTime: boolean;
  penalties: boolean;
  /** i18n keys of round names, first round first ("cup.r32", ..., "cup.final"). */
  roundKeys: string[];
  prizeMoneyByRound: number[];
  /** Group stage before knockouts (continental style), optional. */
  groups?: { count: number; size: number; qualifyPerGroup: number };
}

export type CompetitionType = 'league' | 'cup' | 'continental';

export interface Competition {
  id: Id;
  name: string;
  shortName: string;
  type: CompetitionType;
  nationId?: Id;
  /** 1 = top division. */
  tier?: number;
  /** 1..100 prestige, drives prize money and player interest. */
  reputation: number;
  seasonId: number;
  clubIds: Id[];
  rules: LeagueRules | CupRules;
  fixtureIds: Id[];
}

// ---------------------------------------------------------------- tactics and lineups

export type FormationId =
  | '4-4-2' | '4-3-3' | '4-2-3-1' | '4-1-4-1' | '4-4-1-1' | '4-1-2-1-2' | '4-5-1'
  | '3-5-2' | '3-4-3' | '3-4-2-1' | '5-3-2' | '5-4-1';

/** Formation slot such as "GK", "LCB", "RCM", "ST". Defined by engine/formations.ts. */
export type SlotId = string;

/** Role such as "ballPlayingDefender", "boxToBox", "targetMan". Defined by engine/roles.ts. */
export type RoleId = string;

/** Each slider is 1..5 with 3 = neutral. Effects must be visible and have counters. */
export interface Tactics {
  formation: FormationId;
  mentality: number;
  pressing: number;
  tempo: number;
  width: number;
  directness: number;
  defensiveLine: number;
  timeWasting?: boolean;
  roles?: Partial<Record<SlotId, RoleId>>;
  setPieceTakers?: { penalty?: Id; freeKick?: Id; corner?: Id };
  captainId?: Id;
}

export interface LineupSlot {
  slot: SlotId;
  position: Position;
  playerId: Id;
}

export interface Lineup {
  formation: FormationId;
  /** Exactly 11 entries; one GK. */
  slots: LineupSlot[];
  bench: Id[];
  tactics: Tactics;
}

// ---------------------------------------------------------------- matches

export interface TeamSheet {
  clubId: Id;
  lineup: Lineup;
  /** Snapshot of every player in the lineup and on the bench. */
  players: Record<Id, Player>;
  /** Team-level morale 0..100. */
  morale: number;
}

export interface MatchContext {
  fixtureId: Id;
  date: GameDate;
  competitionId: Id;
  home: TeamSheet;
  away: TeamSheet;
  neutralVenue?: boolean;
  /** Scales the injury rate (settings); 1 when missing. */
  injuryFactor?: number;
  knockout?: {
    extraTime: boolean;
    penalties: boolean;
    /** First-leg score for second legs: [home club goals, away club goals] of the tie so far. */
    aggregate?: [number, number];
  };
  /** 0..1: derby, final or title decider ≈ 1. Affects big-match personality. */
  importance: number;
  weather?: 'clear' | 'rain' | 'snow' | 'wind' | 'heat';
  /** Max substitutions allowed (default 5). */
  maxSubs?: number;
}

export type MatchEventType =
  | 'kickoff' | 'halftime' | 'fulltime' | 'extraTime' | 'shootout'
  | 'chance' | 'shot' | 'goal' | 'ownGoal' | 'save' | 'miss' | 'block' | 'woodwork'
  | 'corner' | 'freeKick' | 'penalty' | 'penaltyMiss' | 'offside'
  | 'foul' | 'yellow' | 'secondYellow' | 'red'
  | 'injury' | 'sub' | 'tacticalChange' | 'possessionSwing';

export interface MatchEvent {
  minute: number;
  /** Optional seconds within the minute, for ordering and animation. */
  second?: number;
  type: MatchEventType;
  team: Side;
  playerId?: Id;
  /** Assister, fouled player, substitute coming on, goalkeeper making the save... */
  otherPlayerId?: Id;
  xg?: number;
  /** Ball position, 0..100 along the pitch (home attacks toward 100) and across it. */
  x?: number;
  y?: number;
  /** Score after this event, [home, away]. */
  score?: [number, number];
  /** A goal from the penalty spot. */
  penalty?: boolean;
  text?: Msg;
}

export interface TeamMatchStats {
  /** 0..100; home + away = 100. */
  possession: number;
  shots: number;
  shotsOnTarget: number;
  xg: number;
  corners: number;
  fouls: number;
  yellow: number;
  red: number;
  offsides: number;
  passes: number;
  /** 0..100 */
  passAccuracy: number;
}

export interface GoalRecord {
  minute: number;
  team: Side;
  scorerId: Id;
  assistId?: Id;
  penalty?: boolean;
  ownGoal?: boolean;
}

export interface MatchSummary {
  homeGoals: number;
  awayGoals: number;
  aet?: boolean;
  shootout?: { home: number; away: number };
  goals: GoalRecord[];
  stats: { home: TeamMatchStats; away: TeamMatchStats };
  attendance?: number;
  /** True when produced by the detailed engine (full event log exists). */
  detailed: boolean;
}

/** A factor that helps explain the result in plain language (the "why" panel). */
export interface ExplanationItem {
  factor:
    | 'chanceQuality' | 'finishing' | 'goalkeeping' | 'midfieldControl' | 'tacticalMatchup'
    | 'fitness' | 'morale' | 'setPieces' | 'discipline' | 'homeAdvantage' | 'individual' | 'luck';
  /** Which side the factor favoured. */
  side: Side;
  /** Relative importance 0..1, for sorting and bar lengths. */
  weight: number;
  text: Msg;
}

export interface MatchReport {
  summary: MatchSummary;
  /** Full log for detailed matches; key events only for quick sims. */
  events: MatchEvent[];
  /** 1.0..10.0 per player who played. */
  ratings: Record<Id, number>;
  minutes: Record<Id, number>;
  /** Fitness after the match, per player who played. */
  fitnessAfter: Record<Id, number>;
  injuries: { playerId: Id; injury: Injury }[];
  cards: { playerId: Id; kind: 'yellow' | 'red' }[];
  manOfTheMatch?: Id;
  explanation: ExplanationItem[];
}

// ---------------------------------------------------------------- fixtures and tables

export interface Fixture {
  id: Id;
  competitionId: Id;
  /** League matchday or cup round index (0-based). */
  round: number;
  date: GameDate;
  homeId: Id;
  awayId: Id;
  leg?: 1 | 2;
  result?: MatchSummary;
}

export interface TableRow {
  clubId: Id;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  gf: number;
  ga: number;
  points: number;
  /** Last results, newest last, max 5. */
  form: ('W' | 'D' | 'L')[];
}

// ---------------------------------------------------------------- transfers

export interface ContractOffer {
  wage: number;
  years: number;
  role: SquadRole;
  releaseClause?: number;
  signingBonus?: number;
  goalBonus?: number;
}

export type OfferStatus =
  | 'pending' | 'countered' | 'accepted' | 'rejected' | 'withdrawn'
  | 'awaitingPlayer' | 'completed' | 'collapsed';

/** `fromClubId` is the buying club, `toClubId` the club that owns the player (none for a free agent). */
export interface TransferOffer {
  id: Id;
  playerId: Id;
  fromClubId: Id;
  toClubId: Id;
  fee: number;
  /** Number of yearly installments (1 = paid upfront). */
  installments?: number;
  sellOnPct?: number;
  loan?: LoanInfo;
  status: OfferStatus;
  counterFee?: number;
  createdDate: GameDate;
  expiresDate: GameDate;
  contract?: ContractOffer;
  /** Negotiation round, to stop endless haggling. */
  round: number;
  /** Why the club or the player answered as they did. */
  reason?: Msg;
  /** The player joins when his contract runs out, without a fee. */
  preContract?: boolean;
  /** Highest fee an AI buyer would pay, for its answer to a counter-offer. */
  limit?: number;
}

export interface TransferRecord {
  date: GameDate;
  playerId: Id;
  fromClubId?: Id;
  toClubId: Id;
  fee: number;
  loan: boolean;
  /** Market value on the day, for checks. */
  value?: number;
}

export interface TransferState {
  window: 'summer' | 'winter' | null;
  offers: TransferOffer[];
  shortlist: Id[];
  history: TransferRecord[];
  /** The user's players on the transfer list, with the asking price. */
  listed?: Record<Id, number>;
  /** Fee installments still to pay. */
  payments?: { due: GameDate; fromClubId: Id; toClubId: Id; amount: number }[];
  /** Players a scout has reported on, and when the report is ready. */
  scouted?: Record<Id, GameDate>;
}

// ---------------------------------------------------------------- manager, board, inbox

export interface BoardObjective {
  id: Id;
  kind: 'leaguePosition' | 'cupRound' | 'youth' | 'finance' | 'style';
  target: number;
  /** Relative importance, objectives of one season sum to 1. */
  weight: number;
  status: 'pending' | 'met' | 'failed';
  text: Msg;
}

export interface Manager {
  name: string;
  nationId: Id;
  clubId?: Id;
  /** 1..100 */
  reputation: number;
  /** 0..100; below the sack threshold the board acts. */
  boardConfidence: number;
  objectives: BoardObjective[];
  history: { seasonId: number; clubId: Id; competitionId: Id; position?: number; trophies: Id[] }[];
  /** Saved lineup/tactics for the user's club. */
  lineup?: Lineup;
  /** This season's confidence changes by reason (league, cup, finance, youth, wages, trophies). */
  boardReasons?: Partial<Record<string, number>>;
  /** When the board warned that confidence is low. */
  warnedOn?: GameDate;
  /** Clubs that would hire the manager, until the given date. */
  jobOffers?: { clubId: Id; until: GameDate }[];
}

export type InboxCategory =
  | 'match' | 'transfer' | 'board' | 'player' | 'youth' | 'scouting'
  | 'finance' | 'news' | 'injury' | 'staff';

export interface InboxItem {
  id: Id;
  date: GameDate;
  category: InboxCategory;
  title: Msg;
  body: Msg;
  read: boolean;
  /** Needs a decision before the game advances (blocks "Continue"). */
  requiresAction?: boolean;
  actions?: { label: Msg; command: Command }[];
  /** Optional links the UI can open: player, club, fixture... */
  refs?: { kind: 'player' | 'club' | 'fixture' | 'competition' | 'offer'; id: Id }[];
}

export interface CalendarEvent {
  date: GameDate;
  kind:
    | 'seasonStart' | 'seasonEnd' | 'windowOpen' | 'windowClose' | 'youthIntake'
    | 'boardReview' | 'contractExpiry' | 'awards' | 'draw';
  refId?: Id;
}

export interface SeasonHistory {
  seasonId: number;
  champions: Record<Id, Id>;
  finalTables: Record<Id, TableRow[]>;
  /** `name` keeps the winner readable after he retires and leaves the save. */
  awards: { key: string; playerId: Id; clubId: Id; value?: number; name?: string }[];
}

// ---------------------------------------------------------------- settings, state, commands

export interface GameSettings {
  lang: Lang;
  difficulty: 'easy' | 'normal' | 'hard';
  /** How often the game stops for decisions; "Continue" skips to the next stop. */
  pace: 'relaxed' | 'standard' | 'quick';
  matchView: 'keyMoments' | 'full' | 'resultOnly';
  autoSave: boolean;
  /** How quickly the board loses faith; normal when missing. */
  boardPatience?: 'patient' | 'normal' | 'strict';
  /** Unhappy players may ask to leave; realistic when missing. */
  transferRequests?: 'off' | 'rare' | 'realistic';
  /** How often players get injured; normal when missing. */
  injuries?: 'low' | 'normal' | 'high';
  /** How fast energy comes back between matches; normal when missing. */
  recovery?: 'slow' | 'normal' | 'fast';
  /** When Continue stops for news: never, for important news, or for every message; important when missing. */
  smartStops?: 'off' | 'important' | 'all';
}

export interface GameState {
  schemaVersion: number;
  /** World seed and current RNG state, so a save reloads deterministically. */
  seed: number;
  rngState: [number, number, number, number];
  idCounter: number;
  date: GameDate;
  seasonId: number;
  settings: GameSettings;
  manager: Manager;
  nations: Record<Id, Nation>;
  clubs: Record<Id, Club>;
  players: Record<Id, Player>;
  competitions: Record<Id, Competition>;
  fixtures: Record<Id, Fixture>;
  transfers: TransferState;
  inbox: InboxItem[];
  calendar: CalendarEvent[];
  history: SeasonHistory[];
  /** Detailed reports for the user's recent matches (keep the last ~10). */
  recentReports: Record<Id, MatchReport>;
}

export type TrainingFocus =
  | 'balanced' | 'fitness' | 'attacking' | 'defending' | 'tactical' | 'setPieces' | 'recovery';

export type IndividualFocus =
  | 'none' | 'finishing' | 'passing' | 'dribbling' | 'defending' | 'physical' | 'goalkeeping'
  | 'newPosition';

export type PlayerTalkTopic =
  | 'praise' | 'criticise' | 'promisePlayingTime' | 'discussContract' | 'discussFuture';

/** Every state change the UI can request. The career module applies them. */
export type Command =
  | { type: 'advance'; until: 'nextStop' | 'nextDay' | 'nextMatch' }
  | { type: 'setLineup'; lineup: Lineup }
  | { type: 'autoPickLineup'; formation?: FormationId }
  | { type: 'makeOffer'; playerId: Id; fee: number; installments?: number; sellOnPct?: number; loan?: LoanInfo }
  | { type: 'respondToOffer'; offerId: Id; response: 'accept' | 'reject' | 'counter'; counterFee?: number }
  | { type: 'offerContract'; playerId: Id; terms: ContractOffer; offerId?: Id }
  | { type: 'releasePlayer'; playerId: Id }
  | { type: 'listPlayer'; playerId: Id; kind: 'transfer' | 'loan' | 'none'; askingPrice?: number }
  | { type: 'promoteYouth'; playerId: Id }
  | { type: 'releaseYouth'; playerId: Id }
  | { type: 'assignScout'; staffId: Id; assignment: ScoutAssignment }
  | { type: 'shortlist'; playerId: Id; on: boolean }
  | { type: 'setTraining'; focus: TrainingFocus; individual?: Record<Id, IndividualFocus> }
  | { type: 'talkToPlayer'; playerId: Id; topic: PlayerTalkTopic }
  | { type: 'acceptJob'; clubId: Id }
  | { type: 'resign' }
  | { type: 'setTicketPrice'; price: number }
  /** Move money between the budgets: a weekly wage budget, paid for from the transfer budget. */
  | { type: 'setBudgets'; wageBudget: number }
  | { type: 'markRead'; inboxId: Id };

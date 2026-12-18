/**
 * Detailed match engine: two possessions a minute, each a chain from build-up through
 * midfield into the final third, down the left, the centre or the right.
 *
 * How often a side creates chances comes from the same strength model as the quick sim
 * (goalExpectation), recalculated during the match from the players on the pitch, their
 * energy and the tactics. The chains decide where, how and who. So both engines agree by
 * design, while substitutions, red cards and tactical changes still matter.
 *
 * Own goals: GoalRecord.team and the event's team are the side that BENEFITS.
 */

import type { LiveMatch, MatchEngine } from '../core/api';
import type { Rng } from '../core/rng';
import type {
  ExplanationItem, GoalRecord, Id, MatchContext, MatchEvent, MatchEventType, MatchReport, Player, Position, Side, SlotId,
  Tactics, TeamMatchStats, TeamSheet,
} from '../core/types';
import { abilityFactor } from './abilities';
import { FORMATIONS } from './formations';
import {
  ASSIST, BOOKING, SCORER, bestRated, clamp, emptyStats, energyDrain, explain, matchRating, penaltyTaker,
  pressLoad, rollInjury, skill, takePenalties,
} from './shared';
import { effectiveRating, goalExpectation } from './strength';
import type { TeamStrength } from './strength';

/** Rates per team and 90 minutes for an average side. Tuned in tests/calibration/detailed.test.ts. */
const E = {
  possessionsPerMinute: 2,
  averageGoals: 1.375,
  /** Corrects for the small effects that do not cancel out (game state, fresh legs, cards). */
  level: 0.906,
  /** Tired legs and substitutes pull the sides together; this restores the gap between strong and weak. */
  spread: 1.05,
  /** Game state: chasing a goal, protecting a lead (both per goal, at most two), settling for a late draw. */
  chase: 0.08,
  protect: 0.02,
  settle: 0.1,
  openShots: 9.9,
  /** Corners that do not follow from a shot. */
  openCorners: 3.1,
  fouls: 11,
  /** Share of fouls close enough to goal for a dangerous free kick. */
  dangerousFouls: 0.2,
  offsides: 1.8,
  penaltyShare: 0.077,
  penaltyGoal: 0.78,
  ownGoalShare: 0.03,
  assistShare: 0.76,
  yellowPerFoul: { home: 0.187, away: 0.214 },
  redPerFoul: 0.0027,
  injuries: 0.45,
  cornerShot: 0.33,
  freeKickShot: 0.45,
  /**
   * Pace per 15-minute block. Steeper than GOAL_BLOCKS, because outfield players tire more
   * than goalkeepers, which by itself would make goals rarer towards the end.
   */
  pace: [0.72, 0.835, 0.965, 1.085, 1.08, 1.36],
  extraTimePace: 0.93,
  /** Change of the chance rate, in log terms, per man fewer on the pitch. */
  manShort: 0.3,
} as const;

/** Kinds of open-play shots: [weight, xG, shortest and longest distance from goal in pitch %]. */
const SHOTS = [
  [0.38, 0.034, 20, 30], [0.44, 0.099, 9, 18], [0.18, 0.26, 3, 8],
] as const;

type Lane = 0 | 1 | 2; // the attacking side's left, centre, right
const LANES: readonly Lane[] = [0, 1, 2];

export interface LivePlayer {
  id: Id;
  slot: SlotId;
  position: Position;
  energy: number;
  booked: boolean;
}

export interface LiveTeam {
  players: LivePlayer[];
  bench: Id[];
  tactics: Tactics;
  subsLeft: number;
  /** Breaks in play still allowed for substitutions; half-time does not count. */
  windowsLeft: number;
  assistant: boolean;
}

/** The live match with what the match screen needs on top of the basic contract. */
export interface DetailedMatch extends LiveMatch {
  team(side: Side): LiveTeam;
  /** Lets the assistant make the planned substitutions of a side the user controls. */
  setAssistant(side: Side, on: boolean): void;
}

interface OnPitch {
  player: Player;
  slot: SlotId;
  position: Position;
  lane: Lane;
  since: number;
}

interface Team {
  side: Side;
  sheet: TeamSheet;
  tactics: Tactics;
  pitch: Map<Id, OnPitch>;
  bench: Player[];
  energy: Record<Id, number>;
  minutes: Record<Id, number>;
  positionOf: Record<Id, Position>;
  points: Record<Id, number>;
  noise: Record<Id, number>;
  booked: Set<Id>;
  goals: number;
  setPieceGoals: number;
  red: number;
  subs: number;
  windows: Set<number>;
  /** Planned changes by minute; carried out only while `assistant` is on. */
  plan: { minute: number; count: number }[];
  assistant: boolean;
  /** The computer also adapts the tactics; false for the user's side. */
  computer: boolean;
  rng: Rng;
  // ---- derived from the pitch, see refresh()
  strength: TeamStrength;
  expected: number;
  finishing: number;
  laneAttack: [number, number, number];
  laneDefence: [number, number, number];
  /** Time on the ball. */
  ball: number;
}

const KEY_EVENTS: ReadonlySet<MatchEventType> = new Set<MatchEventType>([
  'goal', 'ownGoal', 'penalty', 'penaltyMiss', 'secondYellow', 'red', 'injury', 'halftime', 'extraTime', 'shootout', 'fulltime',
]);

const laneOf = (tactics: Tactics, slot: SlotId): Lane => {
  const y = FORMATIONS[tactics.formation].find((s) => s.slot === slot)?.y ?? 50;
  return y < 35 ? 0 : y > 65 ? 2 : 1;
};

function makeTeam(side: Side, sheet: TeamSheet, rng: Rng, userSide: Side | undefined, maxSubs: number): Team {
  const tactics = { ...sheet.lineup.tactics, formation: sheet.lineup.formation };
  const team: Team = {
    side, sheet, tactics, pitch: new Map(), bench: [], energy: {}, minutes: {}, positionOf: {}, points: {}, noise: {},
    booked: new Set(), goals: 0, setPieceGoals: 0, red: 0, subs: 0, windows: new Set(), plan: [], assistant: true,
    computer: side !== userSide, rng, expected: 0, finishing: 65, laneAttack: [0, 0, 0], laneDefence: [0, 0, 0], ball: 0,
    strength: { attack: 0, midfield: 0, defence: 0, stamina: 0, attackPace: 0, defencePace: 0 },
  };
  for (const { slot, position, playerId } of sheet.lineup.slots) {
    const player = sheet.players[playerId];
    if (!player) continue;
    team.pitch.set(playerId, { player, slot, position, lane: laneOf(tactics, slot), since: 0 });
    team.positionOf[playerId] = position;
  }
  team.bench = sheet.lineup.bench.map((id) => sheet.players[id]).filter((p): p is Player => p !== undefined);
  for (const p of [...[...team.pitch.values()].map((o) => o.player), ...team.bench]) {
    team.energy[p.id] = p.condition.fitness;
    team.noise[p.id] = rng.normal(0, 0.28);
  }
  const planned = Math.min(maxSubs, rng.weighted([2, 3, 4, 5], (k) => [0, 0, 0.08, 0.22, 0.35, 0.35][k] ?? 0));
  const windows = [rng.chance(0.3) ? 45 : rng.int(54, 63), rng.int(64, 73), rng.int(74, 86)];
  team.plan = windows.map((minute, i) => ({ minute, count: Math.floor((planned + 2 - i) / 3) }));
  return team;
}

function createMatch(ctx: MatchContext, rng: Rng, userSide?: Side): DetailedMatch {
  const maxSubs = ctx.maxSubs ?? 5;
  const home = makeTeam('home', ctx.home, rng.fork('home'), userSide, maxSubs);
  const away = makeTeam('away', ctx.away, rng.fork('away'), userSide, maxSubs);
  const teams = [home, away] as const;
  const stats: Record<Side, TeamMatchStats> = { home: emptyStats(), away: emptyStats() };
  const events: MatchEvent[] = [];
  const goals: GoalRecord[] = [];
  const cards: MatchReport['cards'] = [];
  const injuries: MatchReport['injuries'] = [];
  const heat = 0.9 + 0.2 * clamp(ctx.importance, 0, 1);
  const injuryRate = (E.injuries * (ctx.injuryFactor ?? 1)) / 90;
  const controlNoise = rng.normal(0, 3.5);
  const [baseHome, baseAway] = ctx.knockout?.aggregate ?? [0, 0];

  let minute = 0;
  let end = 90;
  let finished = false;
  let aet = false;
  let shootout: { home: number; away: number } | undefined;
  let control = 0.5;
  let stale = true;
  let delivered = 0;
  let second = 0;
  /** True while a minute is being played; changes between minutes count for the next one. */
  let inPlay = false;

  const other = (t: Team) => (t === home ? away : home);
  const adjust = (t: Team, id: Id, delta: number) => { t.points[id] = (t.points[id] ?? 0) + delta; };
  /** Attack direction: coordinates are written from the attacking side's view and stored from the home side's. */
  const at = (t: Team, x: number, y: number) =>
    t === home ? { x: Math.round(x), y: Math.round(y) } : { x: Math.round(100 - x), y: Math.round(100 - y) };
  const emit = (type: MatchEventType, t: Team, rest: Partial<MatchEvent> = {}) => {
    events.push({ minute: inPlay ? minute : Math.min(end, minute + 1), second, type, team: t.side, ...rest });
    second = Math.min(59, second + 3);
  };
  const laneY = (lane: Lane) => rng.float(0, 1) * 24 + [6, 38, 70][lane]!;

  // ---------------------------------------------------------------- strength during the match

  function liveSheet(t: Team): TeamSheet {
    const players: Record<Id, Player> = {};
    const slots = [...t.pitch.values()].map((o) => {
      players[o.player.id] = { ...o.player, condition: { ...o.player.condition, fitness: t.energy[o.player.id] ?? 60 } };
      return { slot: o.slot, position: o.position, playerId: o.player.id };
    });
    return { ...t.sheet, players, lineup: { formation: t.tactics.formation, slots, bench: [], tactics: t.tactics } };
  }

  function refresh(): void {
    const sheets = { home: liveSheet(home), away: liveSheet(away) };
    const exp = goalExpectation({ ...ctx, ...sheets });
    home.strength = exp.homeStrength;
    away.strength = exp.awayStrength;
    const short = home.pitch.size - away.pitch.size;
    home.expected = exp.home ** E.spread * Math.exp(E.manShort * short) * E.level;
    away.expected = exp.away ** E.spread * Math.exp(-E.manShort * short) * E.level;
    const ball = 50 + 1.1 * (home.strength.midfield - away.strength.midfield) + (ctx.neutralVenue ? 0 : 1.5) + controlNoise + 4 * short;
    control = clamp(ball, 25, 75) / 100;
    for (const t of teams) {
      const sums = { attack: [0, 0, 0], attackW: [0, 0, 0], defence: [0, 0, 0], defenceW: [0, 0, 0] };
      let finishing = 0, weight = 0;
      for (const o of t.pitch.values()) {
        if (o.position === 'GK') continue;
        const rating = effectiveRating(sheets[t.side].players[o.player.id] ?? o.player, o.position);
        const threat = SCORER[o.position] + ASSIST[o.position];
        finishing += o.player.attributes.finishing * SCORER[o.position];
        weight += SCORER[o.position];
        for (const lane of LANES) {
          const near = o.lane === lane ? 1 : o.lane === 1 || lane === 1 ? 0.35 : 0;
          sums.attack[lane]! += rating * threat * near;
          sums.attackW[lane]! += threat * near;
          sums.defence[lane]! += rating * (2.2 - threat) * near;
          sums.defenceW[lane]! += (2.2 - threat) * near;
        }
      }
      t.finishing = weight > 0 ? finishing / weight : 60;
      for (const lane of LANES) {
        t.laneAttack[lane] = sums.attackW[lane]! > 0 ? sums.attack[lane]! / sums.attackW[lane]! : 50;
        t.laneDefence[lane] = sums.defenceW[lane]! > 0 ? sums.defence[lane]! / sums.defenceW[lane]! : 50;
      }
    }
    stale = false;
  }

  /** A side that is behind takes more risks, a side in front holds back, and a late draw often suits both. */
  function urgency(t: Team): number {
    const lead = t === home ? baseHome + home.goals - baseAway - away.goals : baseAway + away.goals - baseHome - home.goals;
    if (lead < 0) return 1 + E.chase * Math.min(2, -lead);
    if (lead > 0) return 1 - E.protect * Math.min(2, lead);
    return minute > 60 ? 1 - E.settle : 1;
  }

  // ---------------------------------------------------------------- people

  function pick(t: Team, weight: (o: OnPitch) => number, r: Rng = rng): OnPitch | undefined {
    const list = [...t.pitch.values()];
    return list.some((o) => weight(o) > 0) ? r.weighted(list, weight) : undefined;
  }

  function leave(t: Team, id: Id): void {
    const o = t.pitch.get(id);
    if (!o) return;
    t.minutes[id] = Math.max(1, minute - o.since);
    t.pitch.delete(id);
    stale = true;
  }

  const atBreak = () => minute === 0 || minute === 45 || minute === 90;
  const canSubstitute = (t: Team) =>
    !finished && t.subs < maxSubs && (atBreak() || t.windows.has(minute) || t.windows.size < 3);

  function bringOn(t: Team, out: OnPitch, player: Player): void {
    if (!atBreak()) t.windows.add(minute);
    leave(t, out.player.id);
    t.bench = t.bench.filter((p) => p !== player);
    t.pitch.set(player.id, { ...out, player, since: minute });
    t.positionOf[player.id] = out.position;
    t.subs++;
    emit('sub', t, { playerId: out.player.id, otherPlayerId: player.id });
  }

  function bestFor(t: Team, position: Position): Player | undefined {
    let best: Player | undefined;
    let bestRating = -Infinity;
    for (const p of t.bench) {
      if ((p.primaryPosition === 'GK') !== (position === 'GK')) continue;
      const rating = effectiveRating(p, position);
      if (rating > bestRating) { best = p; bestRating = rating; }
    }
    return best;
  }

  /** Someone has to stand in goal: the reserve keeper if possible, otherwise an outfield player. */
  function ensureKeeper(t: Team): void {
    if ([...t.pitch.values()].some((o) => o.position === 'GK')) return;
    const leastUseful = [...t.pitch.values()].sort((a, b) => SCORER[b.position] - SCORER[a.position])[0];
    if (!leastUseful) return;
    const keeper = bestFor(t, 'GK');
    const inGoal = { ...leastUseful, slot: 'GK', position: 'GK' as const, lane: 1 as const };
    if (keeper && canSubstitute(t)) bringOn(t, inGoal, keeper);
    else {
      t.pitch.set(leastUseful.player.id, inGoal);
      t.positionOf[leastUseful.player.id] = 'GK';
    }
    stale = true;
  }

  function assistantSubs(t: Team): void {
    const due = t.plan.filter((p) => p.minute <= minute && p.count > 0);
    if (due.length === 0 || !t.assistant) return;
    const behind = t.goals < other(t).goals;
    for (const step of due) {
      for (; step.count > 0; step.count--) {
        if (!canSubstitute(t)) { step.count = 0; break; }
        // Tired and booked players come off first, unless the bench has nobody close; keepers stay on.
        const out = pick(t, (o) => {
          if (o.position === 'GK' || o.since > 0) return 0;
          const tired = 130 - (t.energy[o.player.id] ?? 60) - o.player.attributes.stamina * 0.4;
          const substitute = bestFor(t, o.position);
          if (!substitute) return 0;
          const now = effectiveRating({ ...o.player, condition: { ...o.player.condition, fitness: t.energy[o.player.id] ?? 60 } }, o.position);
          const drop = Math.max(0, now - effectiveRating(substitute, o.position));
          const keepAttack = behind && SCORER[o.position] >= 0.5 ? 0.6 : 1;
          return Math.max(1, tired) * (0.4 + SCORER[o.position]) * (t.booked.has(o.player.id) ? 1.5 : 1) * keepAttack * Math.exp(-drop / 6);
        }, t.rng);
        const player = out && bestFor(t, out.position);
        if (!out || !player) { step.count = 0; break; }
        bringOn(t, out, player);
      }
    }
  }

  function computerTactics(t: Team): void {
    if (!t.computer || (minute !== 65 && minute !== 80)) return;
    const lead = t.goals - other(t).goals;
    const change = lead < 0 ? 1 : lead > 0 && minute === 80 ? -1 : 0;
    const mentality = clamp(t.tactics.mentality + change, 1, 5);
    if (mentality === t.tactics.mentality) return;
    t.tactics = { ...t.tactics, mentality };
    stale = true;
    emit('tacticalChange', t);
  }

  // ---------------------------------------------------------------- shots and set pieces

  function scored(t: Team, o: OnPitch, event: Partial<MatchEvent>, extra: Partial<GoalRecord>): void {
    t.goals++;
    goals.push({ minute, team: t.side, scorerId: o.player.id, ...extra });
    emit(extra.ownGoal ? 'ownGoal' : 'goal', t, { ...event, playerId: o.player.id, score: [home.goals, away.goals] });
  }

  function shoot(t: Team, lane: Lane, laneEdge: number, from: 'open' | 'corner' | 'freeKick'): void {
    const opponent = other(t);
    const header = from !== 'open';
    const shooter = pick(t, (o) => {
      const a = o.player.attributes;
      if (header) return (SCORER[o.position] + (o.position === 'CB' ? 0.55 : 0.1)) * skill(a.heading, a.jumping) * abilityFactor(o.player, 'header') * (o.position === 'GK' ? 0 : 1);
      return SCORER[o.position] * skill(a.offTheBall) * abilityFactor(o.player, 'score') * (o.lane === lane ? 1.4 : 1);
    });
    if (!shooter) return;
    const [, baseXg, near, far] = header ? [0, 0.1, 5, 13] as const : rng.weighted(SHOTS, (s) => s[0]);
    const quality = (t.expected / E.averageGoals) ** 0.45 * laneEdge;
    const xg = clamp(baseXg * quality * rng.float(0.7, 1.3), 0.01, 0.85);
    const s = stats[t.side];
    s.shots++;
    s.xg += xg;
    const distance = rng.float(near, far);
    const spread = [-1, 0, 1][lane]! * Math.min(20, distance) * 0.7;
    const place = { xg: Math.round(xg * 100) / 100, ...at(t, 100 - distance, clamp(50 + spread + rng.normal(0, 6), 12, 88)) };
    const id = shooter.player.id;
    const keeper = [...opponent.pitch.values()].find((o) => o.position === 'GK');

    const edge = clamp(Math.exp(0.012 * ((header ? shooter.player.attributes.heading : shooter.player.attributes.finishing) - t.finishing)) * (header ? 1 : 1 + 0.02 * (shooter.player.weakFoot - 3)), 0.75, 1.3);
    if (rng.chance(xg * (header ? 1 : edge))) {
      const assist = rng.chance(E.assistShare)
        ? pick(t, (o) => {
          const a = o.player.attributes;
          return o === shooter ? 0 : ASSIST[o.position] * (1 + 0.05 * (o.player.skillMoves - 3)) * skill(a.passing, a.vision, a.crossing) * abilityFactor(o.player, 'create') * (o.lane === lane ? 1.4 : 1);
        })
        : undefined;
      s.shotsOnTarget++;
      adjust(t, id, 1);
      if (assist) adjust(t, assist.player.id, 0.6);
      if (from !== 'open') t.setPieceGoals++;
      const extra = assist ? { assistId: assist.player.id } : {};
      scored(t, shooter, { ...place, ...(assist ? { otherPlayerId: assist.player.id } : {}) }, extra);
      return;
    }
    if (xg > 0.3) adjust(t, id, -0.15);
    const end = rng.next();
    if (end < 0.265) {
      s.shotsOnTarget++;
      adjust(t, id, 0.07);
      if (keeper) adjust(opponent, keeper.player.id, 0.1 + xg * 0.5);
      emit('save', t, { ...place, playerId: id, ...(keeper ? { otherPlayerId: keeper.player.id } : {}) });
      if (rng.chance(0.2)) corner(t);
    } else if (end < 0.56) {
      const blocker = pick(opponent, (o) => (o.position === 'GK' ? 0 : BOOKING[o.position] * (1.1 - SCORER[o.position])));
      if (blocker) adjust(opponent, blocker.player.id, 0.06);
      emit('block', t, { ...place, playerId: id, ...(blocker ? { otherPlayerId: blocker.player.id } : {}) });
      if (rng.chance(0.42)) corner(t);
    } else {
      emit(end < 0.577 ? 'woodwork' : 'miss', t, { ...place, playerId: id });
    }
  }

  function corner(t: Team): void {
    stats[t.side].corners++;
    emit('corner', t, at(t, 99, rng.chance(0.5) ? 1 : 99));
    if (rng.chance(E.cornerShot)) shoot(t, 1, 1, 'corner');
  }

  function penalty(t: Team): void {
    const taker = penaltyTaker(t);
    if (!taker) return;
    emit('penalty', t, at(t, 89, 50));
    const s = stats[t.side];
    s.shots++;
    s.xg += E.penaltyGoal;
    const id = taker.player.id;
    const place = { xg: E.penaltyGoal, ...at(t, 89, 50) };
    const keeper = [...other(t).pitch.values()].find((o) => o.position === 'GK');
    const save = keeper ? abilityFactor(keeper.player, 'penaltySave') : 1;
    if (rng.chance(clamp((E.penaltyGoal + 0.003 * (taker.player.attributes.penalties - 74)) * save, 0.65, 0.9))) {
      s.shotsOnTarget++;
      adjust(t, id, 0.7);
      scored(t, taker, { ...place, penalty: true }, { penalty: true });
    } else {
      adjust(t, id, -0.6);
      emit('penaltyMiss', t, { ...place, playerId: id });
    }
  }

  // ---------------------------------------------------------------- fouls, cards, injuries

  function foul(by: Team, x: number, y: number): void {
    const s = stats[by.side];
    s.fouls++;
    const o = pick(by, (p) =>
      BOOKING[p.position] * (0.5 + p.player.attributes.aggression / 100) * (by.booked.has(p.player.id) ? 0.5 : 1) * abilityFactor(p.player, 'booking'));
    if (!o) return;
    const id = o.player.id;
    // Coordinates from the fouled side's view.
    emit('foul', by, { playerId: id, ...at(other(by), x, y) });
    if (rng.chance(E.redPerFoul * heat)) return sendOff(by, id, 'red');
    if (!rng.chance(E.yellowPerFoul[by.side] * heat)) return;
    if (!by.booked.has(id)) {
      by.booked.add(id);
      s.yellow++;
      cards.push({ playerId: id, kind: 'yellow' });
      adjust(by, id, -0.2);
      emit('yellow', by, { playerId: id });
    } else if (rng.chance(0.4)) sendOff(by, id, 'secondYellow'); // booked players hold back
  }

  function sendOff(t: Team, id: Id, type: 'red' | 'secondYellow'): void {
    stats[t.side].red++;
    t.red++;
    cards.push({ playerId: id, kind: 'red' });
    adjust(t, id, -1.5);
    emit(type, t, { playerId: id });
    leave(t, id);
    ensureKeeper(t);
  }

  function injure(t: Team): void {
    const o = pick(t, (p) =>
      (0.4 + p.player.personality.injuryProneness / 16) * (1 + Math.max(0, 80 - (t.energy[p.player.id] ?? 80)) / 60) *
      (p.position === 'GK' ? 0.4 : 1));
    if (!o) return;
    injuries.push({ playerId: o.player.id, injury: rollInjury(ctx, rng) });
    emit('injury', t, { playerId: o.player.id });
    const replacement = canSubstitute(t) ? bestFor(t, o.position) : undefined;
    if (replacement) bringOn(t, o, replacement);
    else leave(t, o.player.id);
    ensureKeeper(t);
  }

  // ---------------------------------------------------------------- one possession

  function possession(pace: number): void {
    const t = rng.chance(control) ? home : away;
    const opponent = other(t);
    const share = t === home ? control : 1 - control;
    /** Turns a rate per 90 minutes into a chance per possession of this side. */
    const each = 1 / (90 * E.possessionsPerMinute * share);
    const expected = t.expected * pace * urgency(t);
    const volume = (expected / E.averageGoals) ** 0.55 * each;

    // Lane: stronger sides of the pitch are used more and give better chances.
    const edges = LANES.map((l) => Math.exp(0.02 * (t.laneAttack[l] - opponent.laneDefence[(2 - l) as Lane])));
    const usage = LANES.map((l) => edges[l]! * (l === 1 ? 0.36 : 0.32 * (1 + 0.12 * (t.tactics.width - 3))));
    const total = usage.reduce((a, b) => a + b, 0);
    const mean = LANES.reduce<number>((sum, l) => sum + (usage[l]! / total) * edges[l]!, 0);
    const lane = rng.weighted(LANES, (l) => usage[l]!);
    const edge = edges[lane]! / mean;

    const finish = {
      shot: E.openShots * volume,
      corner: E.openCorners * volume,
      offside: E.offsides * each * (1 + 0.12 * (opponent.tactics.defensiveLine - 3) + 0.08 * (t.tactics.directness - 3)),
      foul: E.fouls * E.dangerousFouls * each,
      penalty: (expected * E.penaltyShare) / E.penaltyGoal * each,
      ownGoal: expected * E.ownGoalShare * each,
    };
    const midfieldFoul = E.fouls * (1 - E.dangerousFouls) * each * (1 + 0.06 * (opponent.tactics.pressing - 3));

    // Build-up and progression. Strong attacks need more entries than a weak chain would give.
    let buildUp = clamp(0.72 + 0.004 * (t.strength.midfield - opponent.strength.midfield) - 0.03 * (opponent.tactics.pressing - 3), 0.5, 0.9);
    let progress = clamp(0.52 + 0.005 * (t.strength.attack - opponent.strength.defence), 0.3, 0.75);
    const need = Object.values(finish).reduce((a, b) => a + b, 0) / 0.92;
    if (buildUp * progress < need) progress = Math.min(0.98, need / buildUp);
    if (buildUp * progress < need) buildUp = Math.min(1, need / progress);

    const carrier = pick(t, (o) => (o.position === 'GK' ? 0.2 : 1) * (o.lane === lane ? 1.6 : 1));
    const lose = (x: number) => emit('possessionSwing', t, { ...(carrier ? { playerId: carrier.player.id } : {}), ...at(t, x, laneY(lane)) });

    t.ball += 0.6;
    if (!rng.chance(buildUp)) return lose(rng.float(14, 42));
    t.ball += 0.5;
    const stopped = midfieldFoul / buildUp;
    if (rng.chance(stopped)) return foul(opponent, rng.float(35, 68), laneY(lane));
    if (!rng.chance(progress)) return lose(rng.float(42, 68));
    t.ball += 0.4;

    let u = rng.next() * buildUp * progress * (1 - stopped);
    if ((u -= finish.shot) < 0) return shoot(t, lane, edge, 'open');
    if ((u -= finish.corner) < 0) return corner(t);
    if ((u -= finish.foul) < 0) {
      foul(opponent, rng.float(70, 82), laneY(lane));
      emit('freeKick', t, at(t, 76, laneY(lane)));
      if (rng.chance(E.freeKickShot)) shoot(t, 1, 1, 'freeKick');
      return;
    }
    if ((u -= finish.offside) < 0) {
      const o = pick(t, (p) => SCORER[p.position]);
      stats[t.side].offsides++;
      return emit('offside', t, { ...(o ? { playerId: o.player.id } : {}), ...at(t, rng.float(72, 88), laneY(lane)) });
    }
    if ((u -= finish.penalty) < 0) {
      foul(opponent, rng.float(86, 94), rng.float(35, 65));
      return penalty(t);
    }
    if (u - finish.ownGoal < 0) {
      const unlucky = pick(opponent, (o) => (o.position === 'GK' ? 0.4 : BOOKING[o.position]));
      if (!unlucky) return;
      adjust(opponent, unlucky.player.id, -0.9);
      return scored(t, unlucky, at(t, 97, 50), { ownGoal: true });
    }
    lose(rng.float(70, 94));
  }

  // ---------------------------------------------------------------- time

  function tick(): void {
    for (const t of teams) { assistantSubs(t); computerTactics(t); }
    if (minute === 0) emit('kickoff', home, { x: 50, y: 50 });
    if (stale || minute % 10 === 0) refresh();
    minute++;
    inPlay = true;
    const pace = minute > 90 ? E.extraTimePace : E.pace[Math.min(5, Math.floor((minute - 1) / 15))] ?? 1;
    for (let i = 0; i < E.possessionsPerMinute; i++) {
      second = Math.round((i * 60) / E.possessionsPerMinute) + rng.int(2, 14);
      if (stale) refresh();
      possession(pace);
    }
    for (const t of teams) {
      const load = pressLoad(t.tactics) / 90;
      for (const o of t.pitch.values()) {
        const id = o.player.id;
        t.energy[id] = clamp((t.energy[id] ?? 60) - energyDrain(o.player, o.position, load), 20, 100);
      }
      if (rng.chance(injuryRate)) injure(t);
    }
    second = 59;
    if (minute === 45) emit('halftime', home, { score: [home.goals, away.goals] });
    if (minute === end) whistle();
    inPlay = false;
    second = 0;
  }

  function whistle(): void {
    const score: [number, number] = [home.goals, away.goals];
    const level = baseHome + home.goals === baseAway + away.goals;
    if (ctx.knockout && level && ctx.knockout.extraTime && !aet) {
      aet = true;
      end = 120;
      return emit('extraTime', home, { score });
    }
    if (ctx.knockout?.penalties && level) {
      shootout = takePenalties(rng);
      emit('shootout', shootout.home > shootout.away ? home : away, { score });
    }
    finished = true;
    emit('fulltime', home, { score });
  }

  // ---------------------------------------------------------------- the user's changes

  /** Places the players on the pitch in the slots of a new formation, best fit first. */
  function reshape(t: Team): void {
    const field = [...t.pitch.values()].filter((o) => o.position !== 'GK');
    const slots = FORMATIONS[t.tactics.formation].filter((s) => s.position !== 'GK').sort((a, b) => a.x - b.x).slice(0, field.length);
    const pairs = field.flatMap((o) => slots.map((s) => ({ o, s, fit: effectiveRating(o.player, s.position) })))
      .sort((a, b) => b.fit - a.fit);
    const placed = new Set<OnPitch>();
    const taken = new Set<SlotId>();
    for (const { o, s } of pairs) {
      if (placed.has(o) || taken.has(s.slot)) continue;
      placed.add(o);
      taken.add(s.slot);
      t.pitch.set(o.player.id, { ...o, slot: s.slot, position: s.position, lane: laneOf(t.tactics, s.slot) });
      t.positionOf[o.player.id] = s.position;
    }
  }

  function report(): MatchReport {
    const ratings: Record<Id, number> = {};
    const minutes: Record<Id, number> = {};
    const fitnessAfter: Record<Id, number> = {};
    const ball = home.ball + away.ball;
    const finalStats = structuredClone(stats);
    finalStats.home.possession = ball > 0 ? Math.round((100 * home.ball) / ball) : 50;
    finalStats.away.possession = 100 - finalStats.home.possession;
    for (const t of teams) {
      const s = finalStats[t.side];
      s.xg = Math.round(s.xg * 100) / 100;
      s.passes = Math.round(s.possession * 8.6 * (minute / 90));
      s.passAccuracy = clamp(Math.round(76 + (s.possession - 50) * 0.35 + 0.15 * (t.strength.midfield - other(t).strength.midfield)), 55, 95);
      const played = { ...t.minutes };
      for (const o of t.pitch.values()) played[o.player.id] = Math.max(1, minute - o.since);
      for (const [id, time] of Object.entries(played)) {
        const conceded = other(t).goals;
        minutes[id] = time;
        fitnessAfter[id] = Math.round(t.energy[id] ?? 60);
        ratings[id] = matchRating({
          position: t.positionOf[id] ?? 'CM', played: time, margin: t.goals - conceded, conceded, points: t.points[id] ?? 0, noise: t.noise[id] ?? 0,
        });
      }
    }
    const manOfTheMatch = bestRated(ratings);
    return {
      summary: {
        homeGoals: home.goals, awayGoals: away.goals, goals: structuredClone(goals), stats: finalStats, detailed: true,
        ...(aet ? { aet } : {}), ...(shootout ? { shootout: { ...shootout } } : {}),
      },
      // Lost balls only animate the live pitch; keeping them would double the size of a save.
      events: events.filter((e) => e.type !== 'possessionSwing').map((e) => ({ ...e })),
      ratings, minutes, fitnessAfter, injuries: structuredClone(injuries), cards: structuredClone(cards),
      ...(manOfTheMatch ? { manOfTheMatch } : {}),
      explanation: explain(home, away, finalStats, reasons()),
    };
  }

  /** What only this engine can tell about the result. */
  function reasons(): ExplanationItem[] {
    const items: ExplanationItem[] = [];
    const add = (factor: ExplanationItem['factor'], h: number, a: number, scale: number) => {
      const weight = clamp(Math.abs(h - a) / scale, 0, 1);
      if (weight >= 0.3) items.push({ factor, side: h > a ? 'home' : 'away', weight, text: { key: `why.${factor}`, params: { home: h, away: a } } });
    };
    const energy = (t: Team) => {
      const field = [...t.pitch.values()].filter((o) => o.position !== 'GK');
      return Math.round(field.reduce((s, o) => s + (t.energy[o.player.id] ?? 60), 0) / Math.max(1, field.length));
    };
    add('setPieces', home.setPieceGoals, away.setPieceGoals, 3);
    add('fitness', energy(home), energy(away), 20);
    return items;
  }

  const sideOf = (side: Side) => (side === 'home' ? home : away);
  refresh();

  return {
    get minute() { return minute; },
    get finished() { return finished; },
    get score(): [number, number] { return [home.goals, away.goals]; },
    step(count, opts) {
      for (let i = 0; i < count && !finished; i++) {
        const before = events.length;
        tick();
        if (opts?.stopAtKeyEvent && events.slice(before).some((e) => KEY_EVENTS.has(e.type))) break;
      }
      const fresh = events.slice(delivered).map((e) => ({ ...e }));
      delivered = events.length;
      return fresh;
    },
    substitute(side, outId, inId) {
      const t = sideOf(side);
      const out = t.pitch.get(outId);
      const player = t.bench.find((p) => p.id === inId);
      if (!out || !player || !canSubstitute(t)) return false;
      bringOn(t, out, player);
      return true;
    },
    setTactics(side, change) {
      const t = sideOf(side);
      const before = t.tactics.formation;
      t.tactics = { ...t.tactics, ...change };
      if (t.tactics.formation !== before) reshape(t);
      stale = true;
      const last = events.at(-1);
      // Several adjustments in one break are one event.
      if (minute > 0 && !(last?.type === 'tacticalChange' && last.team === side && last.minute > minute)) emit('tacticalChange', t);
    },
    setAssistant(side, on) { sideOf(side).assistant = on; },
    team(side) {
      const t = sideOf(side);
      return {
        players: [...t.pitch.values()].map((o) => ({
          id: o.player.id, slot: o.slot, position: o.position, energy: Math.round(t.energy[o.player.id] ?? 60), booked: t.booked.has(o.player.id),
        })),
        bench: t.bench.map((p) => p.id), tactics: structuredClone(t.tactics), subsLeft: maxSubs - t.subs,
        windowsLeft: 3 - t.windows.size, assistant: t.assistant,
      };
    },
    report,
  };
}

export interface DetailedEngine extends MatchEngine {
  /** `userSide`: the computer leaves this side's tactics alone; its assistant can be switched off. */
  start(ctx: MatchContext, rng: Rng, userSide?: Side): DetailedMatch;
}

export const matchEngine: DetailedEngine = {
  start: createMatch,
  simulate(ctx, rng) {
    const match = createMatch(ctx, rng);
    match.step(Infinity);
    return match.report();
  },
};

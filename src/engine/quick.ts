/**
 * Quick simulation for matches nobody watches. The score comes from a Dixon-Coles
 * model; scorers, cards, injuries, subs and box scores are then drawn to fit it.
 *
 * Simplification: a red card does not change the score, because goals are drawn first.
 * Own goals: GoalRecord.team and the event's team are the side that BENEFITS.
 */

import type { QuickSim } from '../core/api';
import type { Rng } from '../core/rng';
import type {
  GoalRecord, Id, MatchContext, MatchEvent, MatchReport, Player, Position, Side, TeamMatchStats, TeamSheet,
} from '../core/types';
import { abilityFactor } from './abilities';
import {
  ASSIST, BOOKING, GOAL_BLOCKS, SCORER, bestRated, clamp, emptyStats, energyDrain, explain, matchRating, penaltyTaker,
  pressLoad, rollInjury, skill, takePenalties,
} from './shared';
import { GOAL_MODEL, benchGap, effectiveRating, goalExpectation } from './strength';

const RATES = {
  penaltyGoalShare: 0.077,
  missedPenalties: 0.03, // per team
  ownGoalShare: 0.03,
  assistShare: 0.76,
  yellow: { home: 2.05, away: 2.35 },
  straightRed: 0.03, // per team
  injury: 0.45, // per team
} as const;

/** Poisson pair with the Dixon-Coles correction for 0-0, 1-0, 0-1 and 1-1. */
export function sampleScore(lh: number, la: number, rng: Rng, rho: number = GOAL_MODEL.rho): [number, number] {
  const tau = (x: number, y: number) => {
    if (x > 1 || y > 1) return 1;
    if (x === 0 && y === 0) return 1 - lh * la * rho;
    if (x === 0) return 1 + lh * rho;
    if (y === 0) return 1 + la * rho;
    return 1 - rho;
  };
  const max = Math.max(1, tau(0, 0), tau(0, 1), tau(1, 0), tau(1, 1));
  for (let i = 0; i < 100; i++) {
    const x = rng.poisson(lh);
    const y = rng.poisson(la);
    if (rng.next() * max < tau(x, y)) return [x, y];
  }
  return [Math.round(lh), Math.round(la)];
}

interface OnPitch {
  player: Player;
  position: Position;
  since: number;
}

interface Team {
  side: Side;
  sheet: TeamSheet;
  pitch: Map<Id, OnPitch>;
  bench: Player[];
  subs: number;
  minutes: Record<Id, number>;
  booked: Set<Id>;
  goals: number;
  red: number;
  points: Record<Id, number>; // rating adjustments
}

type Moment = { minute: number; order: number; team: Team; kind: 'goal' | 'penaltyMiss' | 'yellow' | 'red' | 'injury' | 'sub' };

function makeTeam(side: Side, sheet: TeamSheet): Team {
  const pitch = new Map<Id, OnPitch>();
  for (const { playerId, position } of sheet.lineup.slots) {
    const player = sheet.players[playerId];
    if (player) pitch.set(playerId, { player, position, since: 0 });
  }
  const bench = sheet.lineup.bench.map((id) => sheet.players[id]).filter((p): p is Player => p !== undefined);
  return { side, sheet, pitch, bench, subs: 0, minutes: {}, booked: new Set(), goals: 0, red: 0, points: {} };
}

function pickOnPitch(team: Team, rng: Rng, weight: (o: OnPitch) => number): OnPitch | undefined {
  const list = [...team.pitch.values()];
  return list.some((o) => weight(o) > 0) ? rng.weighted(list, weight) : undefined;
}

function goalMinute(rng: Rng): number {
  const block = rng.weighted([0, 1, 2, 3, 4, 5], (i) => GOAL_BLOCKS[i] ?? 0);
  return block * 15 + rng.int(1, 15);
}

function simulate(ctx: MatchContext, rng: Rng): MatchReport {
  const exp = goalExpectation(ctx);
  const home = makeTeam('home', ctx.home);
  const away = makeTeam('away', ctx.away);
  const teams = [home, away] as const;
  const maxSubs = ctx.maxSubs ?? 5;
  const events: MatchEvent[] = [];
  const goals: GoalRecord[] = [];
  const cards: MatchReport['cards'] = [];
  const injuries: MatchReport['injuries'] = [];
  const stats: Record<Side, TeamMatchStats> = { home: emptyStats(), away: emptyStats() };
  // The detailed engine makes real substitutions; here a deep bench is worth a small bonus instead.
  const depth = { home: clamp(benchGap(ctx.home) - 7, -7, 10), away: clamp(benchGap(ctx.away) - 7, -7, 10) };
  const { created, allowed } = GOAL_MODEL.bench;
  const lambda: Record<Side, number> = {
    home: exp.home * Math.exp(created * depth.home + allowed * depth.away),
    away: exp.away * Math.exp(created * depth.away + allowed * depth.home),
  };
  const penalties: Record<Side, number> = { home: 0, away: 0 };
  const adjust = (team: Team, id: Id, delta: number) => { team.points[id] = (team.points[id] ?? 0) + delta; };

  // ---- what happens when
  const moments: Moment[] = [];
  const add = (team: Team, kind: Moment['kind'], minute: number) => moments.push({ team, kind, minute, order: moments.length });
  const [hg, ag] = sampleScore(lambda.home, lambda.away, rng);
  const heat = 0.9 + 0.2 * clamp(ctx.importance, 0, 1);
  for (const team of teams) {
    const score = team === home ? hg : ag;
    for (let i = 0; i < score; i++) add(team, 'goal', goalMinute(rng));
    for (let i = rng.poisson(RATES.missedPenalties); i > 0; i--) add(team, 'penaltyMiss', rng.int(5, 90));
    // Bookings become more likely as the match goes on.
    for (let i = rng.poisson(RATES.yellow[team.side] * heat); i > 0; i--) add(team, 'yellow', Math.ceil(90 * Math.sqrt(rng.next()) || 1));
    if (rng.chance(RATES.straightRed * heat)) add(team, 'red', rng.int(15, 90));
    for (let i = rng.poisson(RATES.injury * (ctx.injuryFactor ?? 1)); i > 0; i--) add(team, 'injury', rng.int(1, 90));
    const planned = Math.min(maxSubs, rng.weighted([2, 3, 4, 5], (k) => [0, 0, 0.08, 0.22, 0.35, 0.35][k] ?? 0));
    const windows = [rng.chance(0.3) ? 46 : rng.int(55, 64), rng.int(60, 74), rng.int(72, 87)];
    for (let i = 0; i < planned; i++) add(team, 'sub', windows[i % windows.length] ?? 70);
  }

  let end = 90;
  const play = () => {
    moments.sort((a, b) => a.minute - b.minute || a.order - b.order);
    for (const m of moments) resolve(m);
    moments.length = 0;
  };

  const leave = (team: Team, id: Id, minute: number) => {
    const o = team.pitch.get(id);
    if (!o) return;
    team.minutes[id] = (team.minutes[id] ?? 0) + Math.max(1, minute - o.since);
    team.pitch.delete(id);
  };

  const bringOn = (team: Team, out: OnPitch, minute: number): boolean => {
    if (team.subs >= maxSubs) return false;
    const isGoal = out.position === 'GK';
    const options = team.bench.filter((p) => (p.primaryPosition === 'GK') === isGoal);
    let best: Player | undefined;
    let bestScore = -Infinity;
    for (const p of options) {
      const s = effectiveRating(p, out.position) + rng.float(0, 3);
      if (s > bestScore) { best = p; bestScore = s; }
    }
    if (!best) return false;
    leave(team, out.player.id, minute);
    team.bench.splice(team.bench.indexOf(best), 1);
    team.pitch.set(best.id, { player: best, position: out.position, since: minute });
    team.subs++;
    events.push({ minute, type: 'sub', team: team.side, playerId: out.player.id, otherPlayerId: best.id });
    return true;
  };

  function resolve({ team, kind, minute }: Moment): void {
    const opponent = team === home ? away : home;
    const s = stats[team.side];
    switch (kind) {
      case 'goal': {
        const penalty = rng.chance(RATES.penaltyGoalShare);
        const ownGoal = !penalty && rng.chance(RATES.ownGoalShare);
        const scorer = ownGoal
          ? pickOnPitch(opponent, rng, (o) => (o.position === 'GK' ? 0.4 : BOOKING[o.position]))
          : penalty ? penaltyTaker(team)
          : pickOnPitch(team, rng, (o) => SCORER[o.position] * skill(o.player.attributes.finishing, o.player.attributes.offTheBall) * (1 + 0.04 * (o.player.weakFoot - 3)) * abilityFactor(o.player, 'score'));
        if (!scorer) return;
        team.goals++;
        const record: GoalRecord = { minute, team: team.side, scorerId: scorer.player.id };
        if (penalty) { record.penalty = true; penalties[team.side]++; }
        if (ownGoal) {
          record.ownGoal = true;
          adjust(opponent, scorer.player.id, -0.9);
        } else {
          adjust(team, scorer.player.id, penalty ? 0.7 : 1);
        }
        if (!penalty && !ownGoal && rng.chance(RATES.assistShare)) {
          const assist = pickOnPitch(team, rng, (o) =>
            o === scorer ? 0 : ASSIST[o.position] * skill(o.player.attributes.passing, o.player.attributes.vision, o.player.attributes.crossing) * abilityFactor(o.player, 'create'));
          if (assist) { record.assistId = assist.player.id; adjust(team, assist.player.id, 0.6); }
        }
        goals.push(record);
        events.push({
          minute, type: ownGoal ? 'ownGoal' : 'goal', team: team.side, playerId: scorer.player.id,
          ...(record.assistId ? { otherPlayerId: record.assistId } : {}),
          score: [home.goals, away.goals],
        });
        return;
      }
      case 'penaltyMiss': {
        const taker = penaltyTaker(team);
        if (!taker) return;
        penalties[team.side]++;
        adjust(team, taker.player.id, -0.6);
        events.push({ minute, type: 'penaltyMiss', team: team.side, playerId: taker.player.id });
        return;
      }
      case 'yellow':
      case 'red': {
        const o = pickOnPitch(team, rng, (x) =>
          BOOKING[x.position] * (0.5 + x.player.attributes.aggression / 100) * (team.booked.has(x.player.id) ? 0.18 : 1) * abilityFactor(x.player, 'booking'));
        if (!o) return;
        const id = o.player.id;
        const second = kind === 'yellow' && team.booked.has(id);
        if (kind === 'yellow' && !second) {
          team.booked.add(id);
          s.yellow++;
          cards.push({ playerId: id, kind: 'yellow' });
          adjust(team, id, -0.2);
          events.push({ minute, type: 'yellow', team: team.side, playerId: id });
          return;
        }
        s.red++;
        team.red++;
        cards.push({ playerId: id, kind: 'red' });
        adjust(team, id, -1.5);
        events.push({ minute, type: second ? 'secondYellow' : 'red', team: team.side, playerId: id });
        leave(team, id, minute);
        return;
      }
      case 'injury': {
        const o = pickOnPitch(team, rng, (x) =>
          (0.4 + x.player.personality.injuryProneness / 16) * (1 + Math.max(0, 80 - x.player.condition.fitness) / 60) *
          (x.position === 'GK' ? 0.4 : 1));
        if (!o) return;
        const injury = rollInjury(ctx, rng);
        injuries.push({ playerId: o.player.id, injury });
        events.push({ minute, type: 'injury', team: team.side, playerId: o.player.id });
        if (!bringOn(team, o, minute)) leave(team, o.player.id, minute);
        return;
      }
      case 'sub': {
        // Tired and booked players come off first; keepers stay on.
        const o = pickOnPitch(team, rng, (x) => {
          if (x.position === 'GK' || x.since > 0) return 0;
          const tired = (110 - x.player.condition.fitness) + (90 - x.player.attributes.stamina);
          return Math.max(1, tired) * (0.4 + SCORER[x.position]) * (team.booked.has(x.player.id) ? 1.5 : 1);
        });
        if (o) bringOn(team, o, minute);
        return;
      }
    }
  }
  play();

  // ---- knockout: extra time and penalties when the tie is level
  let aet = false;
  let shootout: { home: number; away: number } | undefined;
  if (ctx.knockout) {
    const [baseH, baseA] = ctx.knockout.aggregate ?? [0, 0];
    const level = () => baseH + home.goals === baseA + away.goals;
    if (level() && ctx.knockout.extraTime) {
      aet = true;
      end = 120;
      events.push({ minute: 90, type: 'extraTime', team: 'home' });
      for (const team of teams) {
        for (let i = rng.poisson(lambda[team.side] * 0.31); i > 0; i--) add(team, 'goal', rng.int(91, 120));
      }
      play();
    }
    if (level() && ctx.knockout.penalties) {
      shootout = takePenalties(rng);
      events.push({ minute: end, type: 'shootout', team: shootout.home > shootout.away ? 'home' : 'away' });
    }
  }
  for (const team of teams) for (const id of [...team.pitch.keys()]) leave(team, id, end);

  // ---- box score
  const control = clamp(50 + 1.1 * (exp.homeStrength.midfield - exp.awayStrength.midfield) + (ctx.neutralVenue ? 0 : 1.5) + rng.normal(0, 5), 25, 75);
  stats.home.possession = Math.round(control);
  stats.away.possession = 100 - stats.home.possession;
  for (const team of teams) {
    const s = stats[team.side];
    const volume = (lambda[team.side] / 1.375) ** 0.55 * (end / 90);
    const scored = goals.filter((g) => g.team === team.side && !g.ownGoal).length;
    const saved = rng.poisson(2.95 * volume);
    const offTarget = rng.poisson(8.2 * volume);
    s.shotsOnTarget = scored + saved;
    s.shots = scored + saved + offTarget;
    const open = Math.max(0, s.shots - penalties[team.side]);
    s.xg = Math.round((open * (lambda[team.side] * 0.915 * (end / 90) / Math.max(1, 12.5 * volume)) * rng.float(0.8, 1.2) + penalties[team.side] * 0.78) * 100) / 100;
    s.corners = rng.poisson(5 * volume);
    s.fouls = s.yellow + s.red + rng.poisson(9);
    s.offsides = rng.poisson(1.8);
    s.passes = Math.round(s.possession * 8.6 * (end / 90) * rng.float(0.92, 1.08));
    s.passAccuracy = clamp(Math.round(76 + (s.possession - 50) * 0.35 + rng.normal(0, 2.5)), 55, 95);
  }

  // ---- ratings and energy
  const ratings: Record<Id, number> = {};
  const minutes: Record<Id, number> = {};
  const fitnessAfter: Record<Id, number> = {};
  for (const team of teams) {
    const opponent = team === home ? away : home;
    const press = pressLoad(team.sheet.lineup.tactics);
    const positionOf = new Map(team.sheet.lineup.slots.map((x) => [x.playerId, x.position]));
    for (const [id, played] of Object.entries(team.minutes)) {
      const p = team.sheet.players[id];
      if (!p) continue;
      const position = positionOf.get(id) ?? p.primaryPosition;
      minutes[id] = played;
      ratings[id] = matchRating({
        position, played, margin: team.goals - opponent.goals, conceded: opponent.goals, points: team.points[id] ?? 0,
        noise: rng.normal(0, 0.45),
      });
      fitnessAfter[id] = Math.round(clamp(p.condition.fitness - energyDrain(p, position, press) * (played / 90), 20, 100));
    }
  }
  const manOfTheMatch = bestRated(ratings);
  return {
    summary: {
      homeGoals: home.goals, awayGoals: away.goals, goals, stats, detailed: false,
      ...(aet ? { aet } : {}), ...(shootout ? { shootout } : {}),
    },
    events, ratings, minutes, fitnessAfter, injuries, cards,
    ...(manOfTheMatch ? { manOfTheMatch } : {}),
    explanation: explain(home, away, stats),
  };
}

export const quickSim: QuickSim = { simulate };


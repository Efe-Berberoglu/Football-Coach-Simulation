/** A match the user watches: wraps the detailed engine in view models and adds the commentary. */

import { matchContext, matchRng } from '../career/match';
import { Rng } from '../core/rng';
import type { GameState, Id, MatchEvent, MatchReport, Msg, Side, Tactics } from '../core/types';
import { matchEngine } from '../engine/detailed';
import { effectiveRating } from '../engine/strength';
import { fixtureView, fullName } from './queries';
import type { LiveEvent, LiveStep, LiveTeamView } from './views';

/** Templates per event type in src/ui/i18n: "commentary.<type>.<1..8>". */
export const COMMENTARY_VARIANTS = 8;

export interface LiveGame {
  readonly fixtureId: Id;
  /** Everything so far, for a screen that opens (again) in the middle of the match. */
  open(): LiveStep;
  step(minutes: number): LiveStep;
  substitute(outId: Id, inId: Id): LiveStep | null;
  setTactics(change: Partial<Tactics>): LiveStep;
  setAssistant(on: boolean): LiveStep;
  report(): MatchReport;
}

export function createLive(state: GameState, fixtureId: Id): LiveGame {
  const fixture = state.fixtures[fixtureId];
  if (!fixture || fixture.result || fixture.date !== state.date) throw new Error(`Fixture ${fixtureId} cannot be played now`);
  const view = fixtureView(state, fixture);
  const userSide = view.userSide;
  if (!userSide) throw new Error(`Fixture ${fixtureId} is not a match of the user`);

  const ctx = matchContext(state, fixtureId);
  const match = matchEngine.start(ctx, matchRng(state, fixtureId), userSide);
  const log: LiveEvent[] = [];
  const lastVariant = new Map<string, number>();

  function commentary(e: MatchEvent): Msg | undefined {
    if (e.type === 'possessionSwing' || e.type === 'shot' || e.type === 'chance') return undefined;
    const kind = e.type !== 'goal' ? e.type : e.penalty ? 'penaltyGoal' : e.otherPlayerId ? 'goalAssisted' : 'goal';
    // Never the same sentence twice in a row for one kind of event.
    let variant = new Rng(`${fixtureId}:text:${log.length}`).int(0, COMMENTARY_VARIANTS - 1);
    if (variant === lastVariant.get(kind)) variant = (variant + 1) % COMMENTARY_VARIANTS;
    lastVariant.set(kind, variant);
    const [home, away] = e.score ?? match.score;
    return {
      key: `commentary.${kind}.${variant + 1}`,
      params: {
        player: fullName(state.players[e.playerId ?? '']), other: fullName(state.players[e.otherPlayerId ?? '']),
        team: view[e.team].shortName, home: view.home.shortName, away: view.away.shortName, score: `${home}-${away}`,
      },
    };
  }

  function collect(events: MatchEvent[]): LiveEvent[] {
    return events.map((e) => {
      const text = commentary(e);
      const event: LiveEvent = {
        ...e, ...(text ? { text } : {}),
        ...(e.playerId ? { player: fullName(state.players[e.playerId]) } : {}),
        ...(e.otherPlayerId ? { otherPlayer: fullName(state.players[e.otherPlayerId]) } : {}),
      };
      log.push(event);
      return event;
    });
  }

  function teamView(side: Side): LiveTeamView {
    const team = match.team(side);
    const players = ctx[side].players;
    const rating = (id: Id, position: LiveTeamView['players'][number]['position'], energy: number) => {
      const p = players[id];
      return p ? Math.round(effectiveRating({ ...p, condition: { ...p.condition, fitness: energy } }, position)) : 0;
    };
    return {
      players: team.players.map((p) => ({
        id: p.id, name: fullName(state.players[p.id]), slot: p.slot, position: p.position, energy: p.energy, booked: p.booked,
        rating: rating(p.id, p.position, p.energy),
      })),
      bench: team.bench.map((id) => {
        const p = players[id];
        const position = p?.primaryPosition ?? 'CM';
        const energy = Math.round(p?.condition.fitness ?? 0);
        return { id, name: fullName(state.players[id]), position, energy, rating: rating(id, position, energy) };
      }),
      tactics: team.tactics, subsLeft: team.subsLeft, windowsLeft: team.windowsLeft, assistant: team.assistant,
    };
  }

  const snapshot = (events: LiveEvent[]): LiveStep => {
    const { summary } = match.report();
    return {
      events,
      match: {
        fixture: view, userSide: userSide!, minute: match.minute, finished: match.finished, score: match.score,
        ...(summary.shootout ? { shootout: summary.shootout } : {}),
        stats: summary.stats, home: teamView('home'), away: teamView('away'),
      },
    };
  };

  return {
    fixtureId,
    open: () => snapshot(structuredClone(log)),
    step: (minutes) => snapshot(collect(match.step(minutes))),
    substitute: (outId, inId) => (match.substitute(userSide, outId, inId) ? snapshot(collect(match.step(0))) : null),
    setTactics(change) {
      match.setTactics(userSide, change);
      return snapshot(collect(match.step(0)));
    },
    setAssistant(on) {
      match.setAssistant(userSide, on);
      return snapshot([]);
    },
    report: () => match.report(),
  };
}

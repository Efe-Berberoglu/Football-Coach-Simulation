import { describe, expect, it } from 'vitest';
import { Rng } from '../../src/core/rng';
import type { MatchContext, MatchReport, Side } from '../../src/core/types';
import { matchEngine } from '../../src/engine/detailed';
import { context, makeTeam } from '../helpers/squad';

const home = makeTeam('h', 70, new Rng('home'));
const away = makeTeam('a', 70, new Rng('away'));
const ctx = context(home, away);
const knockout: MatchContext = { ...ctx, knockout: { extraTime: true, penalties: true } };
const many = (c: MatchContext, n: number, seed = 'm') =>
  Array.from({ length: n }, (_, i) => matchEngine.simulate(c, new Rng(`${seed}${i}`)));
const mean = (n: number, f: (i: number) => number) => {
  let sum = 0;
  for (let i = 0; i < n; i++) sum += f(i);
  return sum / n;
};
const sides: Side[] = ['home', 'away'];

describe('detailed engine', () => {
  it('gives the same match for the same seed, stepped or simulated', () => {
    const whole = matchEngine.simulate(ctx, new Rng('same'));
    const live = matchEngine.start(ctx, new Rng('same'));
    while (!live.finished) {
      live.step(7);
      live.report(); // looking must not change anything
    }
    expect(live.report()).toEqual(whole);
    expect(matchEngine.simulate(ctx, new Rng('other'))).not.toEqual(whole);
  });

  it('keeps the report consistent with the events', () => {
    for (const r of many(ctx, 150)) {
      const { summary: s, events } = r;
      expect(s.detailed).toBe(true);
      expect(s.goals.filter((g) => g.team === 'home')).toHaveLength(s.homeGoals);
      expect(s.goals.filter((g) => g.team === 'away')).toHaveLength(s.awayGoals);
      expect(s.stats.home.possession + s.stats.away.possession).toBe(100);
      for (const side of sides) {
        const own = events.filter((e) => e.team === side);
        const count = (...types: string[]) => own.filter((e) => types.includes(e.type)).length;
        const stats = s.stats[side];
        expect(stats.shots).toBe(count('goal', 'save', 'miss', 'block', 'woodwork', 'penaltyMiss'));
        expect(stats.shotsOnTarget).toBe(count('goal', 'save'));
        expect(stats.corners).toBe(count('corner'));
        expect(stats.fouls).toBe(count('foul'));
        expect(stats.yellow).toBe(count('yellow'));
        expect(stats.red).toBe(count('red', 'secondYellow'));
        expect(stats.offsides).toBe(count('offside'));
        expect(count('sub')).toBeLessThanOrEqual(5);
      }
      const times = events.map((e) => e.minute);
      expect(times).toEqual([...times].sort((x, y) => x - y));
      for (const e of events) {
        for (const v of [e.x, e.y]) if (v !== undefined) expect(v >= 0 && v <= 100).toBe(true);
      }
      expect(events.some((e) => e.type === 'possessionSwing')).toBe(false);
    }
  });

  it('counts minutes, ratings and energy for everyone who played', () => {
    for (const r of many(ctx, 60, 'p')) {
      const ids = Object.keys(r.minutes).sort();
      expect(Object.keys(r.ratings).sort()).toEqual(ids);
      expect(Object.keys(r.fitnessAfter).sort()).toEqual(ids);
      const offEarly = r.summary.stats.home.red + r.summary.stats.away.red + r.injuries.length;
      const total = Object.values(r.minutes).reduce((a, b) => a + b, 0);
      if (offEarly === 0) expect(total).toBe(22 * 90);
      for (const id of ids) {
        expect(r.ratings[id]).toBeGreaterThanOrEqual(3);
        expect(r.ratings[id]).toBeLessThanOrEqual(10);
        expect(r.fitnessAfter[id]).toBeLessThanOrEqual(100);
      }
      expect(r.manOfTheMatch && ids.includes(r.manOfTheMatch)).toBe(true);
    }
  });

  it('decides every knockout tie, with extra time and penalties when level', () => {
    let extra = 0, shootouts = 0;
    for (const r of many(knockout, 200, 'k')) {
      const s = r.summary;
      if (s.aet) { extra++; expect(r.events.at(-1)?.minute).toBe(120); }
      if (s.homeGoals === s.awayGoals) {
        shootouts++;
        expect(s.shootout && s.shootout.home !== s.shootout.away).toBe(true);
      } else expect(s.shootout).toBeUndefined();
    }
    expect(extra).toBeGreaterThan(20);
    expect(shootouts).toBeGreaterThan(5);
    expect(shootouts).toBeLessThan(extra);
  });

  it('counts the first leg in two-legged ties', () => {
    for (const r of many({ ...knockout, knockout: { extraTime: true, penalties: true, aggregate: [0, 1] } }, 100, 'l')) {
      const level = 0 + r.summary.homeGoals === 1 + r.summary.awayGoals;
      expect(r.summary.shootout !== undefined).toBe(level);
    }
  });

  it('never mutates the team sheets', () => {
    const before = JSON.stringify(ctx);
    matchEngine.simulate(ctx, new Rng('pure'));
    expect(JSON.stringify(ctx)).toBe(before);
  });
});

describe('live match', () => {
  it('stops at key events when asked', () => {
    const live = matchEngine.start(ctx, new Rng('keys'));
    while (!live.finished) {
      const events = live.step(90, { stopAtKeyEvent: true });
      const last = events.filter((e) => e.minute >= live.minute).map((e) => e.type);
      expect(last.some((t) => ['goal', 'ownGoal', 'penalty', 'penaltyMiss', 'secondYellow', 'red', 'injury', 'halftime', 'fulltime'].includes(t))).toBe(true);
    }
  });

  it('allows five substitutions in three windows, half-time excluded', () => {
    const live = matchEngine.start(ctx, new Rng('quiet'), 'home');
    live.setAssistant('home', false);
    const swap = () => {
      const { players, bench } = live.team('home');
      const out = players.find((p) => p.position !== 'GK' && !p.id.startsWith('used'))!;
      const sub = bench.find((id) => home.players[id]!.primaryPosition !== 'GK')!;
      return live.substitute('home', out.id, sub);
    };
    live.step(45);
    expect(swap()).toBe(true); // half-time costs no window
    expect(live.team('home')).toMatchObject({ subsLeft: 4, windowsLeft: 3 });
    for (const left of [2, 1, 0]) {
      live.step(5);
      expect(swap()).toBe(true);
      expect(live.team('home').windowsLeft).toBe(left);
    }
    expect(swap()).toBe(true); // same window, fifth change
    expect(swap()).toBe(false);
    expect(live.team('home').subsLeft).toBe(0);
  });

  it('refuses substitutions that make no sense', () => {
    const live = matchEngine.start(ctx, new Rng('no'), 'home');
    const { players, bench } = live.team('home');
    expect(live.substitute('home', 'nobody', bench[0]!)).toBe(false);
    expect(live.substitute('home', players[1]!.id, players[2]!.id)).toBe(false);
    expect(live.substitute('away', players[1]!.id, bench[0]!)).toBe(false);
    expect(live.substitute('home', players[1]!.id, bench[0]!)).toBe(true);
    expect(live.substitute('home', bench[0]!, players[1]!.id)).toBe(false); // nobody comes back on
  });

  it('leaves the user side alone when the assistant is off', () => {
    for (let i = 0; i < 40; i++) {
      const live = matchEngine.start(ctx, new Rng(`off${i}`), 'home');
      live.setAssistant('home', false);
      const events = live.step(90);
      const injured = new Set(events.filter((e) => e.type === 'injury').map((e) => e.playerId));
      const mine = events.filter((e) => e.team === 'home');
      const keeperOff = mine.some((e) => e.type === 'red' || e.type === 'secondYellow');
      if (!keeperOff) for (const e of mine.filter((x) => x.type === 'sub')) expect(injured.has(e.playerId)).toBe(true);
      expect(mine.some((e) => e.type === 'tacticalChange')).toBe(false);
    }
  });

  it('moves the players when the formation changes', () => {
    const live = matchEngine.start(ctx, new Rng('shape'), 'home');
    live.step(30);
    const before = live.team('home').players.map((p) => p.id).sort();
    live.setTactics('home', { formation: '3-5-2', mentality: 5 });
    const { players, tactics } = live.team('home');
    expect(tactics).toMatchObject({ formation: '3-5-2', mentality: 5 });
    expect(players.map((p) => p.id).sort()).toEqual(before);
    expect(new Set(players.map((p) => p.slot)).size).toBe(players.length);
    expect(players.filter((p) => p.position === 'CB')).toHaveLength(3);
    live.step(90);
    expect(live.finished).toBe(true);
  });

  it('always has a keeper on the pitch', () => {
    for (let i = 0; i < 300; i++) {
      const live = matchEngine.start(ctx, new Rng(`gk${i}`));
      live.step(90);
      for (const side of sides) expect(live.team(side).players.filter((p) => p.position === 'GK')).toHaveLength(1);
    }
  });
});

describe('what decides a match', () => {
  const points = (r: MatchReport) =>
    r.summary.homeGoals > r.summary.awayGoals ? 3 : r.summary.homeGoals === r.summary.awayGoals ? 1 : 0;

  it('makes fresh substitutes worth something', () => {
    const goalsLate = (change: boolean) => mean(1500, (i) => {
      const live = matchEngine.start(context(home, away, { neutralVenue: true }), new Rng(`sub${i}`), 'home');
      live.setAssistant('home', false);
      live.step(45);
      const [h, a] = live.score;
      if (change) {
        // Replace the attackers with equally good, rested players.
        for (const p of live.team('home').players.filter((x) => ['ST', 'LW', 'RW'].includes(x.position))) {
          const sub = live.team('home').bench.find((id) => home.players[id]!.positions[p.position]);
          if (sub) live.substitute('home', p.id, sub);
        }
      }
      live.step(45);
      return live.score[0] - h - (live.score[1] - a);
    });
    // Backups are 6 points weaker but fresh: roughly even, never a disaster.
    expect(goalsLate(true) - goalsLate(false)).toBeGreaterThan(-0.15);
  }, 60_000);

  it('punishes a red card', () => {
    const matches = many(context(home, away, { neutralVenue: true }), 2500, 'r');
    const early = matches.filter((r) => r.events.some((e) => e.team === 'home' && e.minute < 60 && (e.type === 'red' || e.type === 'secondYellow')));
    expect(early.length).toBeGreaterThan(30);
    const avg = (list: MatchReport[]) => list.reduce((s, r) => s + points(r), 0) / list.length;
    expect(avg(early)).toBeLessThan(avg(matches) - 0.3);
  }, 60_000);
});

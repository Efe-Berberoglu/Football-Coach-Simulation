import { beforeEach, describe, expect, it } from 'vitest';
import { advance, playUserMatch } from '../../src/career/advance';
import { apply, startCareer } from '../../src/career/commands';
import { matchContext } from '../../src/career/match';
import { LOW, moraleReasons, recordMinutes, REQUEST_DAYS, ROLE_MINUTES, targetMorale, weeklyMorale } from '../../src/career/morale';
import { squadOf } from '../../src/career/squads';
import { ACADEMY_SIZE, expectedStars, PREVIEW_DAYS, previewIntakes, runIntakes } from '../../src/career/youth';
import { Rng } from '../../src/core/rng';
import type { Club, GameState, Player } from '../../src/core/types';
import { decodeState, encodeState } from '../../src/save/store';
import { defaultWorldConfig, worldGenerator } from '../../src/world/generate';

const fresh = encodeState((() => {
  const s = worldGenerator.generate(defaultWorldConfig({ seed: 33, lang: 'tr', managerName: 'T' }));
  startCareer(s, Object.values(s.competitions)[0]!.clubIds[6]!);
  return s;
})());
let state: GameState;
const club = (): Club => state.clubs[state.manager.clubId!]!;
const star = (): Player => squadOf(state, club()).find((p) => !p.youth)!;
const keys = (p: Player) => moraleReasons(state, p).map((r) => r.key);
beforeEach(() => { state = decodeState(fresh); });

describe('morale', () => {
  it('counts minutes over the last ten matches and skips injured matches', () => {
    const p = star();
    for (let i = 0; i < 12; i++) recordMinutes(state, club().id, { [p.id]: 90 });
    expect(p.recentMinutes).toHaveLength(10);
    p.condition.injury = { type: 'hamstring', startDate: state.date, returnDate: state.date + 20 } as never;
    recordMinutes(state, club().id, {});
    expect(p.recentMinutes).toHaveLength(10);
    expect(p.recentMinutes!.every((m) => m === 90)).toBe(true);
  });

  it('lists playing time against the role, and a star on the bench is unhappy', () => {
    const p = star();
    p.contract!.role = 'star';
    p.recentMinutes = [0, 0, 0, 90, 0, 0, 0, 0, 10, 0];
    const reason = moraleReasons(state, p).find((r) => r.key === 'tooLittle')!;
    expect(reason.delta).toBeLessThanOrEqual(-10);
    expect(reason.params).toMatchObject({ played: 2, of: 10 });
    p.contract!.role = 'backup';
    p.recentMinutes = Array(10).fill(90 * ROLE_MINUTES.backup);
    expect(keys(p)).not.toContain('tooLittle');
  });

  it('moves morale a quarter of the way to the target each Monday', () => {
    const p = star();
    p.condition.morale = 80;
    const target = targetMorale(moraleReasons(state, p));
    weeklyMorale(state);
    expect(p.condition.morale).toBeCloseTo(80 + (target - 80) * 0.25, 0);
  });

  it('never asks a happy regular starter to leave, but long unhappiness does', () => {
    const happy = star();
    happy.contract!.role = 'star';
    happy.recentMinutes = Array(10).fill(90);
    happy.condition.morale = 70;
    const sad = squadOf(state, club()).filter((p) => !p.youth)[1]!;
    sad.contract!.role = 'star';
    sad.recentMinutes = Array(10).fill(0);
    sad.condition.morale = 10;
    for (let week = 0; week < 12; week++) { weeklyMorale(state); state.date += 7; }
    expect(happy.transferRequest).toBeUndefined();
    expect(sad.condition.morale).toBeLessThan(LOW);
    expect(sad.transferRequest).toBeDefined();
    expect(state.transfers.listed?.[sad.id]).toBeDefined();
    expect(state.inbox.some((m) => m.title.key === 'inbox.transferRequest.title')).toBe(true);
  });

  it('respects the transfer request setting', () => {
    state.settings.transferRequests = 'off';
    const sad = star();
    sad.recentMinutes = Array(10).fill(0);
    sad.contract!.role = 'star';
    sad.condition.morale = 10;
    for (let week = 0; week < 30; week++) { weeklyMorale(state); state.date += 7; }
    expect(sad.transferRequest).toBeUndefined();
    expect(REQUEST_DAYS.rare).toBeGreaterThan(REQUEST_DAYS.realistic);
  });

  it('keeps or breaks a promise of minutes and says so', () => {
    const p = star();
    p.contract!.role = 'important';
    p.recentMinutes = Array(10).fill(0);
    expect(apply(state, { type: 'talkToPlayer', playerId: p.id, topic: 'promisePlayingTime' }).ok).toBe(true);
    expect(keys(p)).toContain('promise');
    expect(apply(state, { type: 'talkToPlayer', playerId: p.id, topic: 'praise' }).error?.key).toBe('error.talkTooSoon');
    state.date += 61;
    weeklyMorale(state);
    expect(p.promise).toBeUndefined();
    expect(keys(p)).toContain('promiseBroken');
    expect(state.inbox.at(-1)!.title.key).toBe('inbox.promiseBroken.title');
  });

  it('takes praise well only when in form', () => {
    const p = star();
    p.condition.form = 7.5;
    apply(state, { type: 'talkToPlayer', playerId: p.id, topic: 'praise' });
    expect(moraleReasons(state, p).find((r) => r.key === 'praised')!.delta).toBeGreaterThan(0);
    const q = squadOf(state, club()).filter((x) => !x.youth)[2]!;
    q.condition.form = 6;
    apply(state, { type: 'talkToPlayer', playerId: q.id, topic: 'praise' });
    expect(moraleReasons(state, q).find((r) => r.key === 'praised')!.delta).toBeLessThan(0);
    const other = Object.values(state.players).find((x) => x.contract && x.contract.clubId !== club().id)!;
    expect(apply(state, { type: 'talkToPlayer', playerId: other.id, topic: 'praise' }).error?.key).toBe('error.notYourPlayer');
  });

  it('records minutes through real matches', () => {
    for (let i = 0; i < 80; i++) {
      const r = advance(state, 'nextStop');
      if (r.stop.kind === 'userMatch') playUserMatch(state, r.stop.refId!);
      if ((star().recentMinutes?.length ?? 0) >= 3) break;
    }
    expect(star().recentMinutes!.length).toBeGreaterThanOrEqual(3);
  });
});

describe('youth intake', () => {
  const intake = () => state.calendar.find((e) => e.kind === 'youthIntake' && e.refId === club().nationId)!;

  it('previews the class 30 days before and delivers exactly that class', () => {
    state.date = intake().date - PREVIEW_DAYS;
    previewIntakes(state, new Rng(1));
    const preview = club().intakePreview!;
    expect(preview.quality).toBeGreaterThanOrEqual(1);
    expect(preview.quality).toBeLessThanOrEqual(5);
    expect(state.inbox.at(-1)!.title.key).toBe('inbox.youthPreview.title');
    const before = club().youthIds.length;
    state.date = intake().date;
    runIntakes(state, new Rng(2));
    expect(club().youthIds.length - before).toBe(preview.count);
    expect(club().intakePreview).toBeUndefined();
    expect(state.inbox.at(-1)!.title.key).toBe('inbox.youthIntake.title');
  });

  it('gives better classes to better facilities and staff, and stronger stars give better players', () => {
    const c = club();
    c.facilities.youth = 5;
    const low = expectedStars(state, c);
    c.facilities.youth = 19;
    expect(expectedStars(state, c)).toBeGreaterThan(low + 1.5);
    // Statistical: five-star classes peak higher than one-star classes.
    const peaks = (quality: number) => {
      const s = decodeState(fresh);
      const k = s.clubs[s.manager.clubId!]!;
      const date = s.calendar.find((e) => e.kind === 'youthIntake' && e.refId === k.nationId)!.date;
      const ids = new Set(k.youthIds);
      k.intakePreview = { date, count: 40, quality };
      s.date = date;
      runIntakes(s, new Rng(quality));
      const fresh40 = k.youthIds.filter((id) => !ids.has(id)).map((id) => s.players[id]!.potential);
      return fresh40.reduce((a, b) => a + b, 0) / fresh40.length;
    };
    expect(peaks(5) - peaks(1)).toBeGreaterThan(6);
  });

  it('fills the academy back to its size over a year', () => {
    state.date = intake().date - PREVIEW_DAYS;
    previewIntakes(state, new Rng(3));
    expect(club().intakePreview!.count).toBeGreaterThanOrEqual(Math.max(2, ACADEMY_SIZE - club().youthIds.length));
  });

  it('uses the injury setting in match contexts', () => {
    const f = Object.values(state.fixtures)[0]!;
    expect(matchContext(state, f.id).injuryFactor).toBeUndefined();
    state.settings.injuries = 'low';
    expect(matchContext(state, f.id).injuryFactor).toBe(0.5);
  });
});

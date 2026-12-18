import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import tr from '../../src/ui/i18n/tr.json';
import { createSaveStore } from '../../src/save/store';
import { createGame } from '../../src/worker/game';

const start = async (db: string) => {
  const game = createGame(createSaveStore(db));
  const choices = game.newGame({ seed: 11, lang: 'tr', managerName: 'Deniz' });
  await game.chooseClub(choices[25]!.club.id);
  return { game, choices };
};

describe('game api', () => {
  it('offers clubs, then shows a consistent home screen', async () => {
    const { game, choices } = await start('g1');
    expect(choices).toHaveLength(314);
    // Choices come nation by nation, top tier first: the first nation's best beats its second tier.
    expect(choices[0]!.squadRating).toBeGreaterThan(choices[30]!.squadRating);
    expect(choices[30]!.tier).toBe(2);
    const home = game.home();
    expect(home.club).toEqual(choices[25]!.club);
    expect(home.objectives[0]!.target).toBe(choices[25]!.expectedPosition);
    expect(home.next?.isToday).toBe(false);
    expect(home.tableExcerpt).toHaveLength(5);
    expect(home.tableExcerpt.some((r) => r.isUser)).toBe(true);
    expect(game.competitions().filter((c) => c.isUser).map((c) => c.type)).toEqual(['league', 'cup']);
    expect(game.lineup().average).toBeGreaterThan(40);
  });

  it('plays a match and reports it everywhere', async () => {
    const { game } = await start('g2');
    const r = await game.advance('nextMatch');
    expect(r.stop.kind).toBe('userMatch');
    expect(game.home().next).toMatchObject({ id: r.stop.refId, isToday: true });
    const match = await game.playMatch(r.stop.refId!);
    expect(match.home.filter((p) => p.starter)).toHaveLength(11);
    expect(match.away.filter((p) => p.starter)).toHaveLength(11);
    expect(match.events.filter((e) => e.type === 'goal' || e.type === 'ownGoal')).toHaveLength(match.fixture.score![0] + match.fixture.score![1]);
    expect(game.match(r.stop.refId!)).toEqual(match);
    expect(game.home().recent[0]).toEqual(match.fixture);
    expect(game.fixtures().find((f) => f.id === r.stop.refId)!.outcome).toMatch(/^[WDL]$/);
  });

  it('lets the user watch a match, change the team and record the result', async () => {
    const { game } = await start('g7');
    const { stop } = await game.advance('nextMatch');
    const id = stop.refId!;
    expect(() => game.stepLive(1)).toThrow('No match is running');
    const opened = game.openLive(id);
    expect(opened.events).toEqual([]);
    expect(opened.match).toMatchObject({ minute: 0, finished: false, score: [0, 0] });
    const side = opened.match.userSide;
    expect(opened.match[side].players).toHaveLength(11);
    expect(opened.match.fixture[side].id).toBe(game.home().club.id);

    game.setLiveAssistant(false);
    const half = game.stepLive(45);
    expect(half.match.minute).toBe(45);
    const ids = new Set(half.events.map((e) => e.text?.key).filter((k) => k !== undefined));
    for (const key of ids) expect(tr).toHaveProperty([key]);

    const out = half.match[side].players.find((p) => p.position !== 'GK')!;
    const sub = half.match[side].bench.find((p) => p.position !== 'GK')!;
    const changed = game.substituteLive(out.id, sub.id)!;
    expect(changed.match[side].players.some((p) => p.id === sub.id)).toBe(true);
    expect(changed.events).toHaveLength(1);
    expect(changed.events[0]).toMatchObject({ type: 'sub', otherPlayer: sub.name });
    expect(game.substituteLive(out.id, sub.id)).toBeNull();
    expect(game.setLiveTactics({ mentality: 5 }).match[side].tactics.mentality).toBe(5);
    // Coming back to the screen continues the same match with its whole log.
    expect(game.openLive(id).events).toHaveLength(half.events.length + 2);
    expect(game.home().next?.isToday).toBe(true); // nothing is recorded yet

    const score = game.stepLive(200).match.score;
    const report = await game.finishLive();
    expect(report.fixture.score).toEqual(score);
    expect([...report.home, ...report.away].find((p) => p.id === sub.id)?.starter).toBe(false);
    expect(game.match(id)).toEqual(report);
    expect(game.lineup().lineup.tactics.mentality).not.toBe(5); // for this match only
    expect(() => game.openLive(id)).toThrow();
  });

  it('forgets the running match when another save is loaded', async () => {
    const { game } = await start('g8');
    const { stop } = await game.advance('nextMatch');
    const before = game.openLive(stop.refId!);
    const first = game.stepLive(30);
    await game.load('auto');
    expect(() => game.stepLive(1)).toThrow('No match is running');
    expect(game.openLive(stop.refId!)).toEqual(before);
    expect(game.stepLive(30)).toEqual(first); // same seed, same match
  });

  it('hides the true potential but stays close to it', async () => {
    const { game } = await start('g3');
    const { players, youth } = game.squad();
    for (const p of [...players, ...youth]) {
      const { ability, potential: [low, high], confidence } = p.report;
      for (const stars of [ability, low, high]) {
        expect(stars * 2).toBe(Math.round(stars * 2));
        expect(stars).toBeGreaterThanOrEqual(0.5);
        expect(stars).toBeLessThanOrEqual(5);
      }
      expect(low).toBeGreaterThanOrEqual(ability);
      expect(high).toBeGreaterThanOrEqual(low);
      if (p.age >= 29) expect([high, confidence]).toEqual([ability, 'high']);
      if (p.age <= 17) expect(confidence).not.toBe('high');
    }
    const view = game.player(players[0]!.id)!;
    expect(view).not.toHaveProperty('personality');
    expect(view).not.toHaveProperty('potential');
    expect(view.headline).toHaveLength(6);
    expect(view.character).toBeDefined();
    expect(view.wageDemand).toBeGreaterThan(0);
    expect(game.player('nobody')).toBeNull();
  });

  it('spreads young players over a range of stars and is less sure about them than about veterans', async () => {
    const { game } = await start('g3b');
    const { players, youth } = game.squad();
    const width = (list: typeof players) => list.reduce((s, p) => s + p.report.potential[1] - p.report.potential[0], 0) / list.length;
    expect(width(youth)).toBeGreaterThan(width(players.filter((p) => p.age >= 24)) + 0.4);
    expect(new Set(players.map((p) => p.report.ability)).size).toBeGreaterThan(3);
  });

  it('buys a player through the transfer screens: search, bid, contract', async () => {
    const { game } = await start('g9');
    const hub = game.transferHub();
    expect(hub.window).toBe('summer');
    const results = game.transferSearch({ group: 'CB', maxValue: hub.budget / 2 });
    expect(results.length).toBeGreaterThan(5);
    expect(results.every((r) => r.position === 'CB' && r.value <= hub.budget / 2)).toBe(true);
    // A player the club can afford in fee and in wages.
    const target = results.find((r) => {
      if (!r.club || r.interest < 45 || r.asking > hub.budget) return false;
      const t = game.transferTalk(r.id);
      return t !== null && t.demands[t.naturalRole] <= hub.wageRoom;
    })!;
    expect(target).toBeDefined();
    expect(game.apply({ type: 'makeOffer', playerId: target.id, fee: target.asking, installments: 1 }).ok).toBe(true);
    const talk = game.transferTalk(target.id)!;
    expect(talk.offer?.status).toBe('accepted');
    expect(talk.canTalk).toBe(true);
    const role = talk.naturalRole;
    const r = game.apply({ type: 'offerContract', playerId: target.id, terms: { wage: talk.demands[role], years: 3, role } });
    expect(r.error?.key).toBeUndefined();
    expect(r.ok).toBe(true);
    expect(game.transferTalk(target.id)).toBeNull();
    expect(game.squad().players.some((p) => p.id === target.id)).toBe(true);
    expect(game.transferHub().budget).toBe(hub.budget - target.asking);
    expect(game.transferHub().recent[0]).toMatchObject({ playerId: target.id, fee: target.asking });
  });

  it('autosaves, and a new session continues from it', async () => {
    const { game } = await start('g4');
    await game.advance('nextMatch');
    const again = createGame(createSaveStore('g4'));
    expect(again.hasGame()).toBe(false);
    expect((await again.listSaves()).map((s) => s.slot)).toEqual(['auto']);
    await again.load('auto');
    expect(again.home()).toEqual(game.home());
    const file = await game.exportSave();
    await again.importSave(file);
    expect(again.squad()).toEqual(game.squad());
  });

  it('explains a damaged or missing save with a text key and keeps the running game', async () => {
    const { game } = await start('g6');
    const before = game.home();
    await expect(game.importSave(new Blob(['nonsense']))).rejects.toThrow('error.save.corrupt');
    await expect(game.load('missing')).rejects.toThrow('error.save.notFound');
    expect(game.home()).toEqual(before);
  });

  it('views are copies: changing them does not change the game', async () => {
    const { game } = await start('g5');
    const before = JSON.stringify(game.lineup());
    game.lineup().lineup.slots[0]!.playerId = 'x';
    game.home().objectives[0]!.target = 99;
    game.inbox()[0]!.read = true;
    expect(JSON.stringify(game.lineup())).toBe(before);
    expect(game.home().unread).toBe(1);
  });
});

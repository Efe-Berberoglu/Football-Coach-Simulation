import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { startCareer } from '../../src/career/commands';
import { SCHEMA_VERSION } from '../../src/core/types';
import { overall } from '../../src/engine/ratings';
import { createSaveStore, decodeState, encodeState, migrate, SaveError } from '../../src/save/store';
import { defaultWorldConfig, worldGenerator } from '../../src/world/generate';

const state = worldGenerator.generate(defaultWorldConfig({ seed: 5, lang: 'en', managerName: 'Şule Öz' }));
const clubId = Object.keys(state.clubs)[0]!;
startCareer(state, clubId);
const bytes = (text: string) => new TextEncoder().encode(text);
const codeOf = (run: () => unknown) => { try { run(); } catch (e) { return e instanceof SaveError ? e.code : e; } return 'no error'; };

describe('save store', () => {
  it('round-trips through IndexedDB without any change', async () => {
    const store = createSaveStore('t1');
    const meta = await store.save('slot1', state);
    expect(meta).toMatchObject({ slot: 'slot1', managerName: 'Şule Öz', clubName: state.clubs[clubId]!.name, date: state.date, schemaVersion: SCHEMA_VERSION });
    expect(JSON.stringify(await store.load('slot1'))).toBe(JSON.stringify(state));
    expect(JSON.stringify(await createSaveStore('t1').load('slot1'))).toBe(JSON.stringify(state));
  });

  it('lists newest first, overwrites and removes', async () => {
    const store = createSaveStore('t2');
    await store.save('a', state);
    await new Promise((r) => setTimeout(r, 5));
    await store.save('b', state);
    expect((await store.list()).map((m) => m.slot)).toEqual(['b', 'a']);
    await new Promise((r) => setTimeout(r, 5));
    await store.save('a', state);
    expect((await store.list()).map((m) => m.slot)).toEqual(['a', 'b']);
    await store.remove('a');
    expect((await store.list()).map((m) => m.slot)).toEqual(['b']);
    await expect(store.load('a')).rejects.toMatchObject({ code: 'notFound' });
  });

  it('exports a compressed file that imports again, and accepts plain JSON', async () => {
    const store = createSaveStore('t3');
    const file = await store.exportFile(state);
    // The 16-league world (M4.1) is about 2.4 times the old one; see DECISIONS.
    expect(file.size).toBeLessThan(2_500_000);
    expect(JSON.stringify(await store.importFile(file))).toBe(JSON.stringify(state));
    expect(decodeState(bytes(JSON.stringify(state))).seed).toBe(state.seed);
  });

  it('refuses damaged, foreign and newer files with a clear code', () => {
    const good = encodeState(state);
    expect(codeOf(() => decodeState(good.slice(0, good.length / 2)))).toBe('corrupt');
    expect(codeOf(() => decodeState(bytes('{"hello":1}')))).toBe('corrupt');
    expect(codeOf(() => decodeState(bytes('')))).toBe('corrupt');
    expect(codeOf(() => decodeState(bytes(JSON.stringify({ ...state, schemaVersion: SCHEMA_VERSION + 1 }))))).toBe('tooNew');
  });

  it('gives players of a schema 1 save the current attributes', () => {
    const old = JSON.parse(JSON.stringify(state)) as typeof state;
    old.schemaVersion = 1;
    for (const p of Object.values(old.players)) {
      const { shotPower, volleys, penalties, longPassing, curve, balance, slidingTackle, reactions, interceptions, ...kept } = p.attributes;
      Object.assign(p, { attributes: { ...kept, decisions: reactions, positioning: interceptions, workRate: 60, leadership: 50, gkOneOnOnes: 9 }, weakFoot: undefined, skillMoves: undefined });
    }
    const raw = JSON.parse(JSON.stringify(old)) as Record<string, unknown>;
    const loaded = migrate(raw) as unknown as typeof state;
    expect(loaded.schemaVersion).toBe(SCHEMA_VERSION);
    for (const p of Object.values(loaded.players)) {
      const now = state.players[p.id]!;
      expect(Object.keys(p.attributes).sort()).toEqual(Object.keys(now.attributes).sort());
      for (const v of Object.values(p.attributes)) expect(v >= 1 && v <= 99 && Number.isInteger(v)).toBe(true);
      for (const v of [p.weakFoot, p.skillMoves]) expect([1, 2, 3, 4, 5]).toContain(v);
      expect(p.attributes.reactions).toBe(now.attributes.reactions);
      expect(Math.abs(overall(p) - overall(now))).toBeLessThanOrEqual(4);
      expect(p.potential).toBeGreaterThanOrEqual(overall(p));
    }
  });

  it('migrates step by step', () => {
    const steps = { 1: (o: Record<string, unknown>) => ({ ...o, a: 1 }), 2: (o: Record<string, unknown>) => ({ ...o, b: o['a'] }) };
    expect(migrate({ schemaVersion: 1 }, steps, 3)).toEqual({ schemaVersion: 3, a: 1, b: 1 });
    expect(codeOf(() => migrate({ schemaVersion: 1 }, {}, 2))).toBe('noMigration');
  });
});

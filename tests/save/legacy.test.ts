/// <reference types="node" />
/**
 * A real save written by the code before M2.3 (commit 8e39e99, schema 2, two nations) must load with
 * today's code and keep playing through every system added since: transfers, finance, the board,
 * morale, youth intakes and smart stops. Regenerate only from an old commit, never from current code.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { advance, playUserMatch } from '../../src/career/advance';
import { apply } from '../../src/career/commands';
import { SCHEMA_VERSION } from '../../src/core/types';
import { decodeState, encodeState } from '../../src/save/store';
import { clubOffice } from '../../src/worker/clubQueries';
import { homeView, lineupView, playerView, squadView, youthView } from '../../src/worker/queries';
import { transferHub } from '../../src/worker/transferQueries';

const bytes = readFileSync(new URL('../fixtures/save-before-m2.3.td', import.meta.url));

const views = (state: ReturnType<typeof decodeState>) => {
  homeView(state); squadView(state); lineupView(state); clubOffice(state); transferHub(state); youthView(state);
  for (const id of state.clubs[state.manager.clubId!]!.squadIds.slice(0, 5)) expect(playerView(state, id)).not.toBeNull();
};

describe('a save from before M2.3', () => {
  it('loads with the current schema and shows every screen', () => {
    const state = decodeState(bytes);
    expect(state.schemaVersion).toBe(SCHEMA_VERSION);
    expect(state.manager.clubId).toBeDefined();
    expect(() => views(state)).not.toThrow();
  });

  it('plays on for half a season with sane money, morale and squads', () => {
    const state = decodeState(bytes);
    const start = state.date;
    const kinds = new Set<string>();
    for (let i = 0; i < 400 && state.date < start + 180; i++) {
      const r = advance(state, 'nextStop');
      kinds.add(r.stop.kind);
      if (r.stop.kind === 'userMatch') playUserMatch(state, r.stop.refId!);
      else if (r.stop.kind === 'decision') {
        const offer = state.manager.jobOffers?.[0];
        if (!state.manager.clubId && offer) expect(apply(state, { type: 'acceptJob', clubId: offer.clubId }).ok).toBe(true);
        else apply(state, { type: 'markRead', inboxId: r.stop.refId! });
      } else if (r.stop.kind === 'seasonEnd') break;
    }
    expect(state.date).toBeGreaterThanOrEqual(start + 180);
    expect(kinds.has('userMatch')).toBe(true);
    for (const club of Object.values(state.clubs)) {
      expect(Number.isFinite(club.finances.balance), club.name).toBe(true);
      expect(Number.isFinite(club.finances.wageBudget), club.name).toBe(true);
      expect(club.squadIds.length, club.name).toBeGreaterThanOrEqual(18);
    }
    for (const p of Object.values(state.players)) {
      expect(p.condition.morale >= 0 && p.condition.morale <= 100, p.id).toBe(true);
      expect(Number.isFinite(p.value), p.id).toBe(true);
    }
    expect(() => views(state)).not.toThrow();
    // And it saves and loads again.
    expect(JSON.stringify(decodeState(encodeState(state)))).toBe(JSON.stringify(state));
  });
});
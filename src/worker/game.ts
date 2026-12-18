/** The game behind the UI: owns the state, applies commands, answers queries and autosaves. */

import type { SaveStore } from '../core/api';
import { createLive } from './live';
import type { LiveGame } from './live';
import { SaveError } from '../save/store';
import type { GameState } from '../core/types';
import { advance, playUserMatch, recordUserMatch } from '../career/advance';
import { apply, startCareer } from '../career/commands';
import { defaultWorldConfig, worldGenerator } from '../world/generate';
import { applyLocalPack, type LocalPack } from '../world/localPack';

/**
 * Local data packs from the git-ignored yerel/ folder (M4.5). The folder exists only on the
 * user's own PC, so public builds find none and keep the fictional names.
 */
const PACK_FILES = import.meta.glob<LocalPack>('../../yerel/*.json', { eager: true, import: 'default' });
/** Tests never use a pack, so they behave the same on every PC. */
const LOCAL_PACKS: readonly LocalPack[] = import.meta.env.MODE === 'test' ? [] : Object.values(PACK_FILES);
import {
  clubChoices, competitionRefs, fixtureList, homeView, lineupView, matchView, playerView, seasonSummary, squadView, tableView, youthView,
} from './queries';
import { clubOffice } from './clubQueries';
import { transferHub, transferSearch, transferTalk } from './transferQueries';
import type { GameApi } from './views';

export const AUTOSAVE_SLOT = 'auto';

/** Turns save problems into an i18n key; the error class does not survive the trip to the UI. */
async function readable<T>(work: Promise<T>): Promise<T> {
  try {
    return await work;
  } catch (e) {
    throw e instanceof SaveError ? new Error(`error.save.${e.code}`, { cause: e }) : e;
  }
}

export function createGame(store: SaveStore): GameApi {
  let state: GameState | undefined;
  /** The match being watched. Not part of a save: after a reload it starts again from the same seed. */
  let live: LiveGame | undefined;
  const running = (): LiveGame => {
    if (!live) throw new Error('No match is running');
    return live;
  };
  const game = (): GameState => {
    if (!state) throw new Error('No game is running');
    return state;
  };
  const autosave = async () => {
    if (state?.settings.autoSave && state.manager.clubId) await store.save(AUTOSAVE_SLOT, state);
  };

  return {
    newGame(input) {
      live = undefined;
      state = worldGenerator.generate(defaultWorldConfig(input));
      for (const pack of LOCAL_PACKS) applyLocalPack(state, pack);
      return clubChoices(state);
    },
    async chooseClub(clubId, difficulty) {
      startCareer(game(), clubId, difficulty);
      await autosave();
    },
    hasGame: () => state?.manager.clubId !== undefined,

    home: () => homeView(game()),
    squad: () => squadView(game()),
    lineup: () => lineupView(game()),
    player: (id) => playerView(game(), id),
    competitions: () => competitionRefs(game()),
    table: (id) => tableView(game(), id),
    fixtures: (id) => fixtureList(game(), id),
    match: (id) => matchView(game(), id),
    inbox: () => structuredClone([...game().inbox].reverse()),
    seasonSummary: (id) => seasonSummary(game(), id),
    transferSearch: (filter) => transferSearch(game(), filter),
    transferHub: () => transferHub(game()),
    transferTalk: (id) => transferTalk(game(), id),
    clubOffice: () => clubOffice(game()),
    youth: () => youthView(game()),

    apply: (cmd) => apply(game(), cmd),
    async advance(until) {
      live = undefined;
      const result = advance(game(), until);
      await autosave();
      return result;
    },
    async playMatch(fixtureId) {
      // A match that is being watched is played to its end, so leaving it cannot undo a bad score.
      if (live?.fixtureId === fixtureId) return this.finishLive();
      const s = game();
      const report = playUserMatch(s, fixtureId);
      const view = matchView(s, fixtureId, report);
      if (!view) throw new Error(`No report for ${fixtureId}`);
      await autosave();
      return view;
    },
    openLive(fixtureId) {
      if (live?.fixtureId !== fixtureId) live = createLive(game(), fixtureId);
      return live.open();
    },
    stepLive: (minutes) => running().step(minutes),
    substituteLive: (outId, inId) => running().substitute(outId, inId),
    setLiveTactics: (change) => running().setTactics(change),
    setLiveAssistant: (on) => running().setAssistant(on),
    async finishLive() {
      const s = game();
      const match = running();
      match.step(Infinity);
      const report = match.report();
      recordUserMatch(s, match.fixtureId, report);
      live = undefined;
      const view = matchView(s, match.fixtureId, report);
      if (!view) throw new Error(`No report for ${match.fixtureId}`);
      await autosave();
      return view;
    },
    markAllRead() {
      for (const m of game().inbox) if (!m.requiresAction) m.read = true;
    },
    updateSettings(change) {
      const s = game();
      s.settings = { ...s.settings, ...change };
      return { ...s.settings };
    },

    listSaves: () => store.list(),
    save: (slot) => store.save(slot, game()),
    async load(slot) {
      state = await readable(store.load(slot));
      live = undefined;
    },
    removeSave: (slot) => store.remove(slot),
    exportSave: () => store.exportFile(game()),
    async importSave(file) {
      state = await readable(store.importFile(file));
      live = undefined;
    },
  };
}

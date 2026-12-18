/**
 * Save persistence: gzip-compressed GameState serialization, schema migration,
 * and IndexedDB slot storage. Runs in a Web Worker and Node (fake-indexeddb).
 */

import { gunzipSync, gzipSync, strFromU8, strToU8 } from 'fflate';
import { openDB } from 'idb';
import type { DBSchema, IDBPDatabase } from 'idb';
import type { SaveMeta, SaveStore } from '../core/api';
import { SCHEMA_VERSION } from '../core/types';
import { Rng } from '../core/rng';
import type { GameState, Player } from '../core/types';
import { overall } from '../engine/ratings';
import { footSkills, upgradeAttributes } from '../world/attributes';
import { curveOf, headroom } from '../world/players';

const DEFAULT_DB_NAME = 'teknik-direktor';
const DB_VERSION = 1;
const GZIP_MAGIC_0 = 0x1f;
const GZIP_MAGIC_1 = 0x8b;

const REQUIRED_NUMBER_FIELDS = [
  'schemaVersion',
  'seed',
  'date',
  'seasonId',
  'idCounter',
] as const;

const REQUIRED_OBJECT_FIELDS = [
  'players',
  'clubs',
  'competitions',
  'fixtures',
  'nations',
  'manager',
  'settings',
  'transfers',
] as const;

const REQUIRED_ARRAY_FIELDS = ['inbox', 'calendar', 'history'] as const;

export type SaveErrorCode = 'notFound' | 'corrupt' | 'tooNew' | 'noMigration';

/** Error thrown when reading, decoding, or migrating save data fails. */
export class SaveError extends Error {
  readonly code: SaveErrorCode;

  constructor(code: SaveErrorCode, message?: string, options?: ErrorOptions) {
    super(message ?? code, options);
    this.name = 'SaveError';
    this.code = code;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/** Upgrades a raw save object from version `v` to `v + 1`. */
export type Migration = (old: Record<string, unknown>) => Record<string, unknown>;

/** Schema migrations keyed by the version they upgrade FROM. */
/** Schema 2: new attribute set, weaker foot, ball skills, and a ceiling above the usual peak. */
function toSchema2(raw: Record<string, unknown>): Record<string, unknown> {
  for (const p of Object.values(raw['players'] as Record<string, Player>)) {
    const rng = new Rng(`schema2:${p.id}`);
    p.attributes = upgradeAttributes(p.attributes as unknown as Record<string, number>, rng);
    Object.assign(p, footSkills(p.attributes, p.primaryPosition, p.foot, rng));
    const age = (Number(raw['date']) - p.birthDate) / 365.25;
    const room = Math.round(headroom(age, p.primaryPosition, curveOf(p.id)));
    p.potential = Math.max(Math.min(94, p.potential + room), p.potential, overall(p));
  }
  return raw;
}

export const MIGRATIONS: Record<number, Migration> = { 1: toSchema2 };

interface SaveDBSchema extends DBSchema {
  meta: {
    key: string;
    value: SaveMeta;
  };
  data: {
    key: string;
    value: Uint8Array;
  };
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function toUint8Array(value: unknown): Uint8Array | null {
  if (value instanceof Uint8Array) return value;
  if (ArrayBuffer.isView(value)) {
    return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
  }
  if (value instanceof ArrayBuffer) {
    return new Uint8Array(value);
  }
  return null;
}

function validateBasicShape(parsed: unknown): Record<string, unknown> {
  if (!isPlainObject(parsed)) {
    throw new SaveError('corrupt', 'Save root must be a JSON object');
  }

  for (const field of REQUIRED_NUMBER_FIELDS) {
    if (!isFiniteNumber(parsed[field])) {
      throw new SaveError('corrupt', `Missing or invalid number field "${field}"`);
    }
  }

  const rngState = parsed['rngState'];
  if (
    !Array.isArray(rngState) ||
    rngState.length !== 4 ||
    !rngState.every(isFiniteNumber)
  ) {
    throw new SaveError('corrupt', 'Missing or invalid "rngState" tuple');
  }

  for (const field of REQUIRED_OBJECT_FIELDS) {
    if (!isPlainObject(parsed[field])) {
      throw new SaveError('corrupt', `Missing or invalid object field "${field}"`);
    }
  }

  for (const field of REQUIRED_ARRAY_FIELDS) {
    if (!Array.isArray(parsed[field])) {
      throw new SaveError('corrupt', `Missing or invalid array field "${field}"`);
    }
  }

  return parsed;
}

/** Encodes a GameState as UTF-8 JSON compressed with gzip (level 6). */
export function encodeState(state: GameState): Uint8Array<ArrayBuffer> {
  return gzipSync(strToU8(JSON.stringify(state)), { level: 6, mtime: 0 });
}

/**
 * Runs schema migrations step by step until `target` (default SCHEMA_VERSION),
 * setting `schemaVersion` after each step.
 */
export function migrate(
  raw: Record<string, unknown>,
  migrations: Record<number, Migration> = MIGRATIONS,
  target: number = SCHEMA_VERSION,
): Record<string, unknown> {
  const initialVersion = raw['schemaVersion'];
  if (
    typeof initialVersion !== 'number' ||
    !Number.isInteger(initialVersion) ||
    initialVersion < 0
  ) {
    throw new SaveError('corrupt', 'Invalid schemaVersion');
  }
  if (initialVersion > target) {
    throw new SaveError(
      'tooNew',
      `Save schema version ${initialVersion} is newer than supported version ${target}`,
    );
  }

  let version = initialVersion;
  let current: Record<string, unknown> = raw;

  while (version < target) {
    const step = migrations[version];
    if (!step) {
      throw new SaveError(
        'noMigration',
        `No migration registered from schema version ${version} to ${version + 1}`,
      );
    }
    const next = step(current);
    if (!isPlainObject(next)) {
      throw new SaveError('corrupt', `Migration from version ${version} did not return an object`);
    }
    version += 1;
    current = { ...next, schemaVersion: version };
  }

  return current;
}

/**
 * Decodes gzip-compressed or plain UTF-8 JSON bytes into a validated,
 * migrated GameState.
 */
export function decodeState(bytes: Uint8Array): GameState {
  const isGzip =
    bytes.length >= 2 && bytes[0] === GZIP_MAGIC_0 && bytes[1] === GZIP_MAGIC_1;

  let jsonBytes: Uint8Array;
  if (isGzip) {
    try {
      jsonBytes = gunzipSync(bytes);
    } catch (err) {
      throw new SaveError('corrupt', 'Failed to decompress gzip save payload', { cause: err });
    }
  } else {
    jsonBytes = bytes;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(strFromU8(jsonBytes)) as unknown;
  } catch (err) {
    throw new SaveError('corrupt', 'Failed to parse save JSON', { cause: err });
  }

  const validated = validateBasicShape(parsed);
  return migrate(validated) as unknown as GameState;
}

/** Creates an IndexedDB-backed SaveStore using `idb`. */
export function createSaveStore(dbName: string = DEFAULT_DB_NAME): SaveStore {
  let dbPromise: Promise<IDBPDatabase<SaveDBSchema>> | null = null;

  function getDb(): Promise<IDBPDatabase<SaveDBSchema>> {
    if (!dbPromise) {
      dbPromise = openDB<SaveDBSchema>(dbName, DB_VERSION, {
        upgrade(db) {
          if (!db.objectStoreNames.contains('meta')) {
            db.createObjectStore('meta');
          }
          if (!db.objectStoreNames.contains('data')) {
            db.createObjectStore('data');
          }
        },
        terminated() {
          dbPromise = null;
        },
      }).catch((err: unknown) => {
        dbPromise = null;
        throw err;
      });
    }
    return dbPromise;
  }

  return {
    async list(): Promise<SaveMeta[]> {
      const db = await getDb();
      const entries = await db.getAll('meta');
      entries.sort((a, b) => b.savedAt - a.savedAt);
      return entries;
    },

    async save(slot: string, state: GameState): Promise<SaveMeta> {
      const clubId = state.manager.clubId;
      const clubName = clubId !== undefined ? (state.clubs[clubId]?.name ?? '') : '';
      const meta: SaveMeta = {
        slot,
        savedAt: Date.now(),
        managerName: state.manager.name,
        clubName,
        date: state.date,
        seasonId: state.seasonId,
        schemaVersion: state.schemaVersion,
      };
      const bytes = encodeState(state);

      const db = await getDb();
      const tx = db.transaction(['meta', 'data'], 'readwrite');
      await Promise.all([
        tx.objectStore('meta').put(meta, slot),
        tx.objectStore('data').put(bytes, slot),
        tx.done,
      ]);
      return meta;
    },

    async load(slot: string): Promise<GameState> {
      const db = await getDb();
      const raw = await db.get('data', slot);
      if (raw === undefined) {
        throw new SaveError('notFound', `Save slot "${slot}" not found`);
      }
      const bytes = toUint8Array(raw);
      if (!bytes) {
        throw new SaveError('corrupt', `Save slot "${slot}" has invalid payload`);
      }
      return decodeState(bytes);
    },

    async remove(slot: string): Promise<void> {
      const db = await getDb();
      const tx = db.transaction(['meta', 'data'], 'readwrite');
      await Promise.all([
        tx.objectStore('meta').delete(slot),
        tx.objectStore('data').delete(slot),
        tx.done,
      ]);
    },

    async exportFile(state: GameState): Promise<Blob> {
      const bytes = encodeState(state);
      return new Blob([bytes], { type: 'application/gzip' });
    },

    async importFile(file: Blob): Promise<GameState> {
      const buffer = await file.arrayBuffer();
      return decodeState(new Uint8Array(buffer));
    },
  };
}

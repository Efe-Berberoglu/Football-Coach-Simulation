import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { href, parseHash, ROUTES } from '../../src/ui/app/router';
import { sortRows } from '../../src/ui/components/ui';
import tr from '../../src/ui/i18n/tr.json';

describe('router', () => {
  it('round-trips every route, with and without an id', () => {
    for (const name of ROUTES) {
      expect(parseHash(href(name))).toEqual({ name });
      expect(parseHash(href(name, 'p_1/ü'))).toEqual({ name, id: 'p_1/ü' });
    }
  });
  it('falls back to the overview', () => {
    for (const hash of ['', '#', '#/', '#/nothing/5']) expect(parseHash(hash)).toEqual({ name: 'home' });
  });
});

describe('sortRows', () => {
  const rows = [{ n: 9, s: 'Çelik' }, { n: 10, s: 'Demir' }, { n: 2, s: 'Cem' }];
  it('sorts numbers as numbers and text by the rules of the language', () => {
    expect(sortRows(rows, (r) => r.n, true, 'tr').map((r) => r.n)).toEqual([10, 9, 2]);
    expect(sortRows(rows, (r) => r.s, false, 'tr').map((r) => r.s)).toEqual(['Cem', 'Çelik', 'Demir']);
    expect(rows[0]!.n).toBe(9);
  });
});

describe('texts in the source', () => {
  it('uses only keys that exist', () => {
    const missing: string[] = [];
    for (const entry of readdirSync('src/ui', { recursive: true, encoding: 'utf8' })) {
      if (!entry.endsWith('.tsx')) continue;
      const code = readFileSync(join('src/ui', entry), 'utf8');
      for (const [, key] of code.matchAll(/\bt\(\s*'([^']+)'/g)) if (key && !(key in tr)) missing.push(`${entry}: ${key}`);
    }
    expect(missing).toEqual([]);
  });
});

import { describe, expect, it } from 'vitest';
import { buildVersion, precacheList, serviceWorkerSource } from '../../tools/pwa';

describe('offline web app', () => {
  it('caches every built file except the worker and source maps, plus the start page', () => {
    expect(precacheList(['index.html', 'assets\\main-1.js', 'assets/main-1.js.map', 'sw.js', 'icons/icon-192.png']))
      .toEqual(['./', './assets/main-1.js', './icons/icon-192.png', './index.html']);
  });

  it('changes the cache name when any file changes, and only then', () => {
    const a = [{ path: 'index.html', bytes: new Uint8Array([1, 2]) }, { path: 'a.js', bytes: new Uint8Array([3]) }];
    const same = [...a].reverse();
    const changed = [a[0]!, { path: 'a.js', bytes: new Uint8Array([4]) }];
    expect(buildVersion(same)).toBe(buildVersion(a));
    expect(buildVersion(changed)).not.toBe(buildVersion(a));
  });

  it('writes a worker that names its cache and lists the files', () => {
    const src = serviceWorkerSource(['./', './index.html'], 'abc123');
    expect(src).toContain("const CACHE = 'td-abc123';");
    expect(src).toContain('["./","./index.html"]');
    // Module scripts are requested with an Origin header; a Vary-aware match would miss them offline.
    expect(src).toContain('ignoreVary: true');
    expect(() => new Function(src)).not.toThrow();
  });
});
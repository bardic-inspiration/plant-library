import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { LEGACY_STORAGE_PREFIX, migrateLegacyKeys, recordsToCarry, STORAGE_PREFIX } from '../lib/legacy-storage';
import { atlasEnv, dataRootFor } from '../lib/library';
import { repoRoot } from '../lib/config';

/** A Map-backed Storage, as localStorage behaves. */
function memoryStorage(init: Record<string, string> = {}) {
  const m = new Map(Object.entries(init));
  return {
    map: m,
    get length() {
      return m.size;
    },
    key: (i: number) => [...m.keys()][i] ?? null,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  };
}

describe('the plant-atlas rename (D85)', () => {
  it('names the site Plant Atlas under /plant-atlas/', () => {
    const root = repoRoot();
    const site = JSON.parse(readFileSync(join(root, 'config/site.json'), 'utf8'));
    const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
    expect(site.title).toBe('Plant Atlas');
    expect(site.base).toBe('/plant-atlas/');
    expect(pkg.name).toBe('plant-atlas');
    expect(pkg.version).toBe('1.0.0');
  });

  it('reads PLANT_ATLAS_* first and falls back to PLANT_LIBRARY_*', () => {
    expect(atlasEnv('DATA', { PLANT_ATLAS_DATA: 'a', PLANT_LIBRARY_DATA: 'b' })).toBe('a');
    expect(atlasEnv('DATA', { PLANT_LIBRARY_DATA: 'b' })).toBe('b');
    expect(atlasEnv('INBOX', { PLANT_ATLAS_INBOX: '', PLANT_LIBRARY_INBOX: '/tmp/x' })).toBe('/tmp/x');
    expect(atlasEnv('INBOX', {})).toBeUndefined();
    expect(dataRootFor('/repo', undefined)).toBe('/repo');
    expect(dataRootFor('/repo', 'tests/fixtures/library')).toBe('/repo/tests/fixtures/library');
  });

  it('moves plant-library: keys to plant-atlas: without overwriting newer values', () => {
    const s = memoryStorage({
      [`${LEGACY_STORAGE_PREFIX}submitter`]: '{"name":"A"}',
      [`${LEGACY_STORAGE_PREFIX}draft:add:plant`]: '{"x":1}',
      [`${LEGACY_STORAGE_PREFIX}draft:note:plant/acer-circinatum`]: '{"old":true}',
      [`${STORAGE_PREFIX}draft:note:plant/acer-circinatum`]: '{"new":true}',
      unrelated: 'keep',
    });
    expect(migrateLegacyKeys(s)).toBe(2);
    expect(Object.fromEntries(s.map)).toEqual({
      unrelated: 'keep',
      [`${STORAGE_PREFIX}submitter`]: '{"name":"A"}',
      [`${STORAGE_PREFIX}draft:add:plant`]: '{"x":1}',
      [`${STORAGE_PREFIX}draft:note:plant/acer-circinatum`]: '{"new":true}',
    });
    expect(migrateLegacyKeys(s)).toBe(0);
  });

  it('leaves storage alone when it refuses', () => {
    const s = memoryStorage({ [`${LEGACY_STORAGE_PREFIX}submitter`]: '{}' });
    const refusing = { ...s, length: 1, key: s.key, getItem: s.getItem, removeItem: s.removeItem, setItem: () => { throw new Error('QuotaExceeded'); } };
    expect(migrateLegacyKeys(refusing)).toBe(0);
    expect(s.map.has(`${LEGACY_STORAGE_PREFIX}submitter`)).toBe(true);
  });

  it('carries only legacy submissions the new store lacks', () => {
    const legacy = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
    expect(recordsToCarry(legacy, [{ id: 'b' }])).toEqual([{ id: 'a' }, { id: 'c' }]);
    expect(recordsToCarry(legacy, [])).toEqual(legacy);
  });
});

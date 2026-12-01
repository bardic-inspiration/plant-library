/**
 * Carrying a contributor's browser storage across the rename from Plant
 * Library to Plant Atlas (D85). Keys written under
 * `plant-library:` before the rename move to `plant-atlas:` the first time
 * the site reads them, so drafts and the remembered submitter aren't lost.
 * Pure over a Storage-like object, so it is tested without a browser.
 */

export const STORAGE_PREFIX = 'plant-atlas:';
export const LEGACY_STORAGE_PREFIX = 'plant-library:';

/** The submissions IndexedDB database, and its name before the rename. */
export const SUBMISSIONS_DB = 'plant-atlas-submissions';
export const LEGACY_SUBMISSIONS_DB = 'plant-library-submissions';

type KeyStore = Pick<Storage, 'length' | 'key' | 'getItem' | 'setItem' | 'removeItem'>;

/**
 * Move every `plant-library:` key to its `plant-atlas:` name. A value
 * already under the new name wins and the old one is dropped. Returns the
 * number of keys moved. Storage that refuses (blocked site data) moves
 * nothing and throws nothing.
 */
export function migrateLegacyKeys(storage: KeyStore): number {
  let moved = 0;
  try {
    const legacy: string[] = [];
    for (let i = 0; i < storage.length; i++) {
      const k = storage.key(i);
      if (k?.startsWith(LEGACY_STORAGE_PREFIX)) legacy.push(k);
    }
    for (const k of legacy) {
      const next = STORAGE_PREFIX + k.slice(LEGACY_STORAGE_PREFIX.length);
      const value = storage.getItem(k);
      if (value !== null && storage.getItem(next) === null) {
        storage.setItem(next, value);
        moved++;
      }
      storage.removeItem(k);
    }
  } catch {
    // Blocked or full storage: leave the old keys where they are.
  }
  return moved;
}

/** Records from the legacy store whose `id` the new store doesn't hold yet. */
export function recordsToCarry<T extends { id: string }>(legacy: readonly T[], current: readonly { id: string }[]): T[] {
  const have = new Set(current.map((r) => r.id));
  return legacy.filter((r) => !have.has(r.id));
}

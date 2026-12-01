/**
 * The `browser` store (spec: submissions.md, Stores): each submission with
 * its files in this browser's IndexedDB. The forms `put` here and My
 * submissions lists it; "Export" bundles one for `inbox import`. A result
 * never reaches the browser, so `result` has none. IndexedDB can be missing
 * or refuse a write (a private window, blocked site data); calls then
 * reject, and the form says the submission wasn't filed.
 *
 * Submissions filed before the rename sit in the old database
 * (`plant-library-submissions`); the first open on a page carries any it
 * holds into this one and deletes it, so My submissions loses nothing (D85).
 */
import { LEGACY_SUBMISSIONS_DB, recordsToCarry, SUBMISSIONS_DB } from '../../../../lib/legacy-storage';
import type { Sent, SubmissionStore } from '../store';

const STORE = 'submissions';

function openDb(name: string): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') return reject(new Error('This browser has no IndexedDB.'));
    const req = indexedDB.open(name, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE, { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB did not open.'));
  });
}

/** The legacy database's submissions, or none when it doesn't exist (opening it then creates nothing). */
function readLegacy(): Promise<Sent[]> {
  return new Promise((resolve) => {
    const req = indexedDB.open(LEGACY_SUBMISSIONS_DB, 1);
    let absent = false;
    req.onupgradeneeded = (e) => {
      // Version 0 means there was no such database: abort, so none is made.
      if (e.oldVersion === 0) {
        absent = true;
        req.transaction?.abort();
      }
    };
    req.onerror = () => {
      if (absent) indexedDB.deleteDatabase(LEGACY_SUBMISSIONS_DB);
      resolve([]);
    };
    req.onsuccess = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        db.close();
        return resolve([]);
      }
      const get = db.transaction(STORE, 'readonly').objectStore(STORE).getAll();
      get.onsuccess = () => {
        db.close();
        resolve(get.result as Sent[]);
      };
      get.onerror = () => {
        db.close();
        resolve([]);
      };
    };
  });
}

/** Carry the legacy database's submissions into the current one, then delete it. Never rejects. */
async function migrateLegacy(db: IDBDatabase): Promise<void> {
  try {
    const legacy = await readLegacy();
    if (legacy.length === 0) return;
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      const store = tx.objectStore(STORE);
      const current = store.getAll();
      current.onsuccess = () => {
        for (const r of recordsToCarry(legacy, current.result as Sent[])) store.add(r);
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
    indexedDB.deleteDatabase(LEGACY_SUBMISSIONS_DB);
  } catch {
    // The old database stays, to be carried over on a later visit.
  }
}

let migrated: Promise<void> | undefined;

async function open(): Promise<IDBDatabase> {
  const db = await openDb(SUBMISSIONS_DB);
  migrated ??= migrateLegacy(db);
  await migrated;
  return db;
}

async function run<T>(mode: IDBTransactionMode, act: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = act(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req.result);
      tx.onerror = () => reject(tx.error ?? new Error('IndexedDB refused the request.'));
      tx.onabort = () => reject(tx.error ?? new Error('IndexedDB aborted the request.'));
    });
  } finally {
    db.close();
  }
}

export const browserStore: SubmissionStore = {
  async put(sent) {
    await run('readwrite', (s) => s.add(sent));
  },
  async list() {
    const all = await run<Sent[]>('readonly', (s) => s.getAll() as IDBRequest<Sent[]>);
    return all.sort((a, b) => (a.id < b.id ? 1 : -1));
  },
  get(id) {
    return run<Sent | undefined>('readonly', (s) => s.get(id) as IDBRequest<Sent | undefined>);
  },
  async result() {
    return undefined;
  },
};

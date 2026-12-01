/**
 * The Atlas's detail modal (docs/site.md, Detail modals): which entry the
 * `detail` URL parameter names, and the full entry it loads on demand
 * (`data/<type>/<id>.json`, P10), cached for the session.
 *
 * The modal's history: opening it from the Atlas pushes one entry and each
 * cross-entry step inside it another, each carrying its depth in
 * `history.state` (`DETAIL_STATE`). Closing goes back that many entries, so
 * Back and Close agree and the Atlas entry underneath is the one the reader
 * left. A modal opened from a loaded URL has depth 0, so closing it replaces
 * the entry instead of leaving the Atlas.
 */
import { url } from '../../../lib/site';
import type { Entry } from '../../../lib/types';

/** The types a modal opens. */
export const DETAIL_TYPES = ['plant', 'project'] as const;
export type DetailType = (typeof DETAIL_TYPES)[number];

/** The key in `history.state` that carries the modal's depth. */
export const DETAIL_STATE = 'atlasDetail';

const ID = /^[a-z0-9][a-z0-9-]*$/;

/** The entry key a `detail` value names (`plant/acer-circinatum`), or undefined for a missing or malformed one. */
export function parseDetail(value: string | undefined | null): string | undefined {
  if (!value) return undefined;
  const [type, id, ...rest] = value.split('/');
  if (rest.length || !(DETAIL_TYPES as readonly string[]).includes(type) || !ID.test(id ?? '')) return undefined;
  return `${type}/${id}`;
}

/** The modal's depth in a history entry's state: how many entries closing it goes back. */
export function detailDepth(state: unknown): number {
  const d = (state as Record<string, unknown> | null)?.[DETAIL_STATE];
  return typeof d === 'number' && Number.isInteger(d) && d > 0 ? d : 0;
}

/** A history state with the modal's depth set, keeping anything else in it. */
export function withDetailDepth(state: unknown, depth: number): Record<string, unknown> {
  const base = state && typeof state === 'object' ? { ...(state as Record<string, unknown>) } : {};
  if (depth > 0) base[DETAIL_STATE] = depth;
  else delete base[DETAIL_STATE];
  return base;
}

/** The entry's full JSON under the base. */
export function entryDataUrl(key: string): string {
  return url(`data/${key}.json`);
}

export type EntryFetch = (input: string) => Promise<Pick<Response, 'ok' | 'status' | 'json'>>;

/** A session cache of full entries. A failed load isn't cached, so a retry fetches again. */
export function entryLoader(fetcher: EntryFetch = (u) => fetch(u)) {
  const cache = new Map<string, Promise<Entry>>();
  const done = new Map<string, Entry>();
  return {
    /** The entry if it has already loaded, for an instant reopen. */
    peek(key: string): Entry | undefined {
      return done.get(key);
    },
    load(key: string): Promise<Entry> {
      let p = cache.get(key);
      if (!p) {
        p = fetcher(entryDataUrl(key)).then(async (r) => {
          if (!r.ok) throw new Error(`The entry didn't load (${r.status}).`);
          const entry = (await r.json()) as Entry;
          done.set(key, entry);
          return entry;
        });
        p.catch(() => cache.delete(key));
        cache.set(key, p);
      }
      return p;
    },
  };
}

export type EntryLoader = ReturnType<typeof entryLoader>;

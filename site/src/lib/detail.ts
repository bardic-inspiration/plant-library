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

/** The key in `history.state` that names the entry an in-modal step came from, for the modal's Back link. */
export const DETAIL_FROM = 'atlasDetailFrom';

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

/** The entry an in-modal step came from, in a history entry's state; undefined for the first entry the modal opened. */
export function detailFrom(state: unknown): string | undefined {
  return parseDetail((state as Record<string, unknown> | null)?.[DETAIL_FROM] as string | undefined);
}

/** A history state naming the entry a step came from (or none), keeping anything else in it. */
export function withDetailFrom(state: unknown, from: string | undefined): Record<string, unknown> {
  const base = state && typeof state === 'object' ? { ...(state as Record<string, unknown>) } : {};
  if (from) base[DETAIL_FROM] = from;
  else delete base[DETAIL_FROM];
  return base;
}

/** The entry's full JSON under the base. */
export function entryDataUrl(key: string): string {
  return url(`data/${key}.json`);
}

/** An entry's detail view under the base, written by `build:index` (lib/detail-view.ts): what the Atlas's modal loads. */
export function detailViewUrl(key: string): string {
  return url(`data/${key}.view.json`);
}

export type EntryFetch = (input: string) => Promise<Pick<Response, 'ok' | 'status' | 'json'>>;

/**
 * A session cache of what the modal shows for each entry: by default the
 * entry's JSON; the Atlas loads each entry's detail view
 * (`detailViewUrl`, lib/detail-view.ts). A failed load isn't cached, so a
 * retry fetches again.
 */
export function entryLoader<T = Entry>(fetcher: EntryFetch = (u) => fetch(u), toUrl: (key: string) => string = entryDataUrl) {
  const cache = new Map<string, Promise<T>>();
  const done = new Map<string, T>();
  return {
    /** The entry if it has already loaded, for an instant reopen. */
    peek(key: string): T | undefined {
      return done.get(key);
    },
    load(key: string): Promise<T> {
      let p = cache.get(key);
      if (!p) {
        p = fetcher(toUrl(key)).then(async (r) => {
          if (!r.ok) throw new Error(`The entry didn't load (${r.status}).`);
          const entry = (await r.json()) as T;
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

export interface EntryLoader<T = Entry> {
  peek(key: string): T | undefined;
  load(key: string): Promise<T>;
}

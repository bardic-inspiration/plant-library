/**
 * A plant list carried in a URL: a named list of palette list items with a
 * palette's site conditions, as print (`/print/?list=…`) and the Submit
 * palette form (`/contribute/?list=…`) read it. Pure and client-safe: no
 * Node imports.
 *
 * A list's lines are plant list items exactly as a palette stores them, and
 * its site is a palette's `site`, so `compatibility` takes them as they are
 * and a list becomes a palette entry without translation.
 */
import vocabJson from '../config/vocab.json' with { type: 'json' };
import { isZone } from './zones';
import type { PaletteSite, PlantListItem, Vocab } from './types';

const defaultVocab = vocabJson as unknown as Vocab;

export interface PlantList {
  name: string;
  site: PaletteSite;
  lines: PlantListItem[];
  /** Show the lines grouped by form (display only; list order is kept). */
  grouped?: boolean;
}

/** The query parameter a URL carries the list in. */
export const SHARE_PARAM = 'list';
/** The longest text a line or a name may hold, as the schema's `shortText`. */
const SHORT = 200;

const KEY = /^plant\/[a-z0-9]+(-[a-z0-9]+)*$/;

/** One line of text as the schema allows it: trimmed, no line breaks, at most 200 characters; empty is undefined. */
export function shortText(v: unknown): string | undefined {
  if (typeof v !== 'string') return undefined;
  const t = v.replace(/[\r\n]+/g, ' ').trim().slice(0, SHORT);
  return t || undefined;
}

function vocabIds(list: string, vocab: Vocab): Set<string> {
  return new Set(((vocab[list] as { id: string }[]) ?? []).map((v) => v.id));
}

function cleanValues(v: unknown, allowed: Set<string>): string[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const out = [...new Set(v.filter((x): x is string => typeof x === 'string' && allowed.has(x)))];
  return out.length ? out : undefined;
}

/** A line read from a URL, kept only if it is a valid palette list item. */
export function cleanLine(raw: unknown): PlantListItem | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Record<string, unknown>;
  const p = r.plant;
  let plant: PlantListItem['plant'] | undefined;
  if (typeof p === 'string') plant = shortText(p);
  else if (p && typeof p === 'object' && typeof (p as { ref?: unknown }).ref === 'string' && KEY.test((p as { ref: string }).ref)) plant = { ref: (p as { ref: string }).ref };
  if (!plant) return undefined;
  const line: PlantListItem = { plant };
  const q = typeof r.quantity === 'number' ? r.quantity : typeof r.quantity === 'string' ? Number(r.quantity) : NaN;
  if (Number.isInteger(q) && q >= 1) line.quantity = q;
  for (const k of ['size', 'spacing', 'note'] as const) {
    const t = shortText(r[k]);
    if (t) line[k] = t;
  }
  return line;
}

/** Site conditions read from a URL: only vocabulary values, a valid zone, and a point. */
export function cleanSite(raw: unknown, vocab: Vocab = defaultVocab): PaletteSite {
  if (!raw || typeof raw !== 'object') return {};
  const r = raw as Record<string, unknown>;
  const site: PaletteSite = {};
  const sun = cleanValues(r.sun, vocabIds('sun', vocab));
  if (sun) site.sun = sun;
  const moisture = cleanValues(r.moisture, vocabIds('moisture', vocab));
  if (moisture) site.moisture = moisture;
  const drainage = cleanValues((r.soil as { drainage?: unknown } | undefined)?.drainage, vocabIds('soilDrainage', vocab));
  if (drainage) site.soil = { drainage };
  if (typeof r.hardinessZone === 'string' && isZone(r.hardinessZone)) site.hardinessZone = r.hardinessZone;
  const loc = r.location as { lat?: unknown; lon?: unknown } | undefined;
  if (loc && typeof loc.lat === 'number' && typeof loc.lon === 'number' && Math.abs(loc.lat) <= 90 && Math.abs(loc.lon) <= 180) site.location = roundPoint(loc.lat, loc.lon);
  return site;
}

/** A point at the 5 decimal places entries allow (about a meter). */
export function roundPoint(lat: number, lon: number): { lat: number; lon: number } {
  const r = (v: number) => Math.round(v * 1e5) / 1e5;
  return { lat: r(lat), lon: r(lon) };
}

/**
 * A list read from a URL; undefined when it isn't one. Unknown keys and
 * invalid values are dropped.
 */
export function cleanList(raw: unknown, vocab: Vocab = defaultVocab): PlantList | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Record<string, unknown>;
  if (!Array.isArray(r.lines)) return undefined;
  const list: PlantList = {
    name: shortText(r.name) ?? 'Shared list',
    site: cleanSite(r.site, vocab),
    lines: r.lines.map(cleanLine).filter((l): l is PlantListItem => l !== undefined),
  };
  if (r.grouped === true) list.grouped = true;
  return list;
}

function toBase64Url(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(s: string): string {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}

/** A list as share text: its name, site, lines, and grouping, as URL-safe base64 of JSON. */
export function encodeList(list: PlantList): string {
  const body: Record<string, unknown> = { name: list.name, site: list.site, lines: list.lines };
  if (list.grouped) body.grouped = true;
  return toBase64Url(JSON.stringify(body));
}

/** A list from share text; undefined when it can't be read. */
export function decodeList(s: string, vocab: Vocab = defaultVocab): PlantList | undefined {
  try {
    return cleanList(JSON.parse(fromBase64Url(s)), vocab);
  } catch {
    return undefined;
  }
}

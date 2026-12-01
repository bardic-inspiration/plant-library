/**
 * Percent-of-palette matching (`docs/site.md#reference-palettes`).
 *
 * Pure, client-safe functions over the static `LibraryIndex` that compare a
 * project's plant list with a reference palette: a saved standard
 * (`palette=palette/<id>`), another project's list (`palette=project/<id>`),
 * or the active species selection (`palette=custom`). Three plain-language
 * modes (P3): `contains` (coverage of the palette), `from` (share of the
 * project's species from the palette), and `from-qty` (share of the project's
 * plants by quantity). Unsourced plain-text names never count on either side;
 * they are reported as skipped (D36).
 */
import { linesFromCsv, type NameIndex } from './export';
import { normalizeName } from './names';
import type { IndexRecord } from './types';

export type PaletteMode = 'contains' | 'from' | 'from-qty';

export const PALETTE_MODES: readonly PaletteMode[] = ['contains', 'from', 'from-qty'];
export const DEFAULT_PALETTE_MODE: PaletteMode = 'contains';
/** The threshold a palette filter takes when the URL gives none (the control's starting value). */
export const DEFAULT_PALETTE_MIN = 75;
/** The threshold presets the control offers beside its numeric input. */
export const PALETTE_MIN_PRESETS: readonly number[] = [25, 50, 75, 100];
/** The URL parameters of a palette filter; none survives without `palette`. */
export const PALETTE_PARAMS = ['palette', 'paletteMin', 'paletteMode', 'paletteCultivars'] as const;

const PALETTE_REF = /^(palette|project)\/[A-Za-z0-9-]+$/;

/** A reference palette filter as the URL states it. */
export interface PaletteSettings {
  /** `palette/<id>`, `project/<id>`, or `custom` (the active `species` selection). */
  ref: string;
  /** Threshold in percent, an integer from 1 to 100. */
  min: number;
  mode: PaletteMode;
  /** `Include cultivars & varieties` (`paletteCultivars=1`). */
  cultivars: boolean;
}

/** Clamp a `paletteMin` value to an integer from 1 to 100, or `null` when it isn't a number. */
export function parsePaletteMin(value: string | undefined): number | null {
  if (value === undefined || value.trim() === '') return null;
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  return Math.min(100, Math.max(1, Math.round(n)));
}

/**
 * Canonical palette parameters within an Atlas query's passthrough `extra`
 * (mutated in place): a malformed `palette` drops the whole filter, a palette
 * without `paletteMin` takes the default threshold, the default mode is
 * omitted, and `paletteCultivars` is kept only as `1`.
 */
export function canonicalPaletteParams(extra: Record<string, string>): void {
  const ref = extra.palette ?? '';
  if (!(ref === 'custom' || PALETTE_REF.test(ref))) {
    for (const k of PALETTE_PARAMS) delete extra[k];
    return;
  }
  extra.paletteMin = String(parsePaletteMin(extra.paletteMin) ?? DEFAULT_PALETTE_MIN);
  const mode = extra.paletteMode as PaletteMode;
  if (!PALETTE_MODES.includes(mode) || mode === DEFAULT_PALETTE_MODE) delete extra.paletteMode;
  if (extra.paletteCultivars !== '1') delete extra.paletteCultivars;
}

/** The palette filter an Atlas query's `extra` carries, or `null` when none. */
export function paletteSettings(extra: Readonly<Record<string, string>>): PaletteSettings | null {
  const ref = extra.palette ?? '';
  if (!(ref === 'custom' || PALETTE_REF.test(ref))) return null;
  const mode = PALETTE_MODES.includes(extra.paletteMode as PaletteMode) ? (extra.paletteMode as PaletteMode) : DEFAULT_PALETTE_MODE;
  return {
    ref,
    min: parsePaletteMin(extra.paletteMin) ?? DEFAULT_PALETTE_MIN,
    mode,
    cultivars: extra.paletteCultivars === '1',
  };
}

/**
 * The key a plant counts under. Exact matching is by `plant/<id>` ref. With
 * cultivars included, a plant with a species epithet (a cultivar, an
 * infraspecific variety, or the species itself) counts as its `genus +
 * species`; a plant with no species epithet (a hybrid named by genus and
 * cultivar) keeps its exact ref.
 */
export function speciesGroupKey(key: string, plant: IndexRecord | undefined, cultivars: boolean): string {
  if (!cultivars || !plant?.nameParts?.length) return key;
  const parts = plant.nameParts;
  const genus = parts[0][0];
  let i = 1;
  if (parts[i]?.[1] === 'r' && parts[i][0] === '×') i++;
  const species = parts[i]?.[1] === 'i' ? parts[i][0] : null;
  return species ? `taxon:${normalizeName(`${genus} ${species}`)}` : key;
}

/** A resolved reference palette: its distinct library species refs and the names skipped. */
export interface ReferencePalette {
  settings: PaletteSettings;
  kind: 'palette' | 'project' | 'custom';
  /** The palette or project record, when the ref names one in the index. */
  record?: IndexRecord;
  /** False when the ref names no palette or project in the index (treated as empty). */
  found: boolean;
  /** Distinct library `plant/<id>` refs (`S_R`), sorted; sizes listed twice count once. */
  species: string[];
  /** The distinct group keys of `species` (equal to `species` with cultivars off). */
  groups: ReadonlySet<string>;
  /** Unsourced plain-text names (and refs to plants the library lacks) left out of `S_R`. */
  skipped: number;
  /** True when no species resolved: no project can match, and the note says so. */
  empty: boolean;
}

/** `plant/<id>` → quantity on a record's list, sizes summed (unsourced names absent). */
export function recordQuantities(record: IndexRecord): Record<string, number> {
  const q = record.card.quantities;
  return q && typeof q === 'object' ? (q as Record<string, number>) : {};
}

/** Refs on a record's list, split into those the library holds and a count of everything else. */
function resolvedRefs(record: IndexRecord, plantByKey: ReadonlyMap<string, IndexRecord>): { refs: string[]; skipped: number } {
  const refs = Object.keys(recordQuantities(record));
  const held = refs.filter((k) => plantByKey.has(k));
  const listed = typeof record.card.plantCount === 'number' ? record.card.plantCount : refs.length;
  // `plantCount` is distinct refs plus distinct unsourced names (D37).
  return { refs: held, skipped: Math.max(0, listed - refs.length) + (refs.length - held.length) };
}

/** Resolve a palette filter against the index; `species` is the query's selection, read for `palette=custom`. */
export function resolveReferencePalette(
  settings: PaletteSettings,
  recordByKey: ReadonlyMap<string, IndexRecord>,
  plantByKey: ReadonlyMap<string, IndexRecord>,
  species: readonly string[],
): ReferencePalette {
  let kind: ReferencePalette['kind'];
  let record: IndexRecord | undefined;
  let refs: string[] = [];
  let skipped = 0;
  if (settings.ref === 'custom') {
    kind = 'custom';
    const distinct = [...new Set(species)];
    refs = distinct.filter((k) => plantByKey.has(k));
    skipped = distinct.length - refs.length;
  } else {
    kind = settings.ref.startsWith('project/') ? 'project' : 'palette';
    const r = recordByKey.get(settings.ref);
    if (r && r.type === kind) {
      record = r;
      ({ refs, skipped } = resolvedRefs(r, plantByKey));
    }
  }
  const sorted = [...new Set(refs)].sort();
  const groups = new Set(sorted.map((k) => speciesGroupKey(k, plantByKey.get(k), settings.cultivars)));
  return {
    settings,
    kind,
    record,
    found: kind === 'custom' || record !== undefined,
    species: sorted,
    groups,
    skipped,
    empty: sorted.length === 0,
  };
}

/** One project compared with the reference palette. */
export interface PaletteMatch {
  /** Distinct shared species, `|S_P ∩ S_R|` (in group keys with cultivars included). */
  shared: number;
  /** The fraction's numerator: shared species, or shared plants by quantity in `from-qty`. */
  numerator: number;
  /** The fraction's denominator: `|S_R|` (`contains`), `|S_P|` (`from`), or the project's plants (`from-qty`). */
  denominator: number;
  /** Exact percentage, or `null` when the denominator is 0 (empty palette, or no species or quantities). */
  percent: number | null;
  /** Whether `percent` meets the threshold. */
  meets: boolean;
  /** Unsourced names on the project, left out of `S_P`. */
  skipped: number;
}

/** Compare one project (or any record with a plant list) with a resolved reference palette. */
export function matchProject(
  project: IndexRecord,
  reference: ReferencePalette,
  plantByKey: ReadonlyMap<string, IndexRecord>,
): PaletteMatch {
  const { cultivars, mode, min } = reference.settings;
  const quantities = recordQuantities(project);
  const { refs, skipped } = resolvedRefs(project, plantByKey);
  const projectGroups = new Map<string, number>();
  for (const k of refs) {
    const g = speciesGroupKey(k, plantByKey.get(k), cultivars);
    projectGroups.set(g, (projectGroups.get(g) ?? 0) + (quantities[k] ?? 0));
  }
  let shared = 0;
  let sharedQty = 0;
  let totalQty = 0;
  for (const [g, q] of projectGroups) {
    totalQty += q;
    if (reference.groups.has(g)) {
      shared++;
      sharedQty += q;
    }
  }
  let numerator = shared;
  let denominator: number;
  if (mode === 'contains') denominator = reference.groups.size;
  else if (mode === 'from') denominator = projectGroups.size;
  else {
    numerator = sharedQty;
    denominator = totalQty;
  }
  if (reference.empty || denominator === 0) return { shared, numerator, denominator, percent: null, meets: false, skipped };
  // Compare in integers so 100% means every one, with no rounding at the threshold.
  return { shared, numerator, denominator, percent: (numerator / denominator) * 100, meets: numerator * 100 >= min * denominator, skipped };
}

/** Whether a species belongs to the reference palette (the `In palette` badge), by group key with cultivars included. */
export function inPalette(speciesKey: string, reference: ReferencePalette, plantByKey: ReadonlyMap<string, IndexRecord>): boolean {
  return reference.groups.has(speciesGroupKey(speciesKey, plantByKey.get(speciesKey), reference.settings.cultivars));
}

/** Reference palette species absent from a project (the modal's *Missing from project* list), in palette order. */
export function missingFromProject(
  project: IndexRecord,
  reference: ReferencePalette,
  plantByKey: ReadonlyMap<string, IndexRecord>,
): string[] {
  const { cultivars } = reference.settings;
  const have = new Set(Object.keys(recordQuantities(project)).map((k) => speciesGroupKey(k, plantByKey.get(k), cultivars)));
  return reference.species.filter((k) => !have.has(speciesGroupKey(k, plantByKey.get(k), cultivars)));
}

/** Palette match order: percentage high to low (no percentage last), then shared species, then name. */
export function comparePaletteMatch(
  a: { match: PaletteMatch; name: string },
  b: { match: PaletteMatch; name: string },
): number {
  const ap = a.match.percent;
  const bp = b.match.percent;
  if ((ap === null) !== (bp === null)) return ap === null ? 1 : -1;
  if (ap !== null && bp !== null && ap !== bp) return bp - ap;
  return b.match.shared - a.match.shared || a.name.localeCompare(b.name);
}

/** A percentage as the rows show it: whole percent, never rounded up to 100% or down to 0% when it isn't exactly that. */
export function formatPercent(percent: number | null): string {
  if (percent === null) return '—';
  const n = Math.round(percent);
  return `${percent < 100 && n === 100 ? 99 : percent > 0 && n === 0 ? 1 : n}%`;
}

/** A match's figures as a row shows them: `86%` and `12/14 palette species` (`contains`), `11/12 project species` (`from`), or `950/1,000 plants` (`from-qty`). */
export function matchFigure(match: PaletteMatch, mode: PaletteMode): { percent: string; fraction: string } {
  const n = (x: number) => x.toLocaleString('en-US');
  const unit = mode === 'contains' ? 'palette species' : mode === 'from' ? 'project species' : 'plants';
  return { percent: formatPercent(match.percent), fraction: `${n(match.numerator)}/${n(match.denominator)} ${unit}` };
}

/** The mode selector's labels, in plain language (P3). */
export const PALETTE_MODE_LABELS: Record<PaletteMode, string> = {
  contains: 'Contains at least',
  from: 'From palette, by species, at least',
  'from-qty': 'From palette, by quantity, at least',
};

/** The removable chip's text: `Palette: Rain garden ≥ 75%`, or `Palette: ≥ 75% from Rain garden` in the `from` modes. */
export function paletteChipLabel(name: string, settings: Pick<PaletteSettings, 'min' | 'mode' | 'cultivars'>): string {
  const body = settings.mode === 'contains' ? `${name} ≥ ${settings.min}%` : `≥ ${settings.min}% from ${name}${settings.mode === 'from-qty' ? ' (by quantity)' : ''}`;
  return `Palette: ${body}${settings.cultivars ? ', with cultivars' : ''}`;
}

/**
 * A query's `extra` with the palette filter set to `settings` (canonical:
 * default mode and cultivars off left out), or cleared with `null`. Other
 * parameters are kept.
 */
export function withPaletteSettings(extra: Readonly<Record<string, string>>, settings: PaletteSettings | null): Record<string, string> {
  const out = { ...extra };
  for (const k of PALETTE_PARAMS) delete out[k];
  if (!settings) return out;
  out.palette = settings.ref;
  out.paletteMin = String(parsePaletteMin(String(settings.min)) ?? DEFAULT_PALETTE_MIN);
  if (settings.mode !== DEFAULT_PALETTE_MODE) out.paletteMode = settings.mode;
  if (settings.cultivars) out.paletteCultivars = '1';
  return out;
}

/** A CSV schedule read as an ad hoc palette (`palette=custom`): the distinct library species it names, and the names left out. */
export interface CsvPalette {
  species: string[];
  /** Names the library doesn't hold, which never count (D36). */
  unsourced: number;
  /** Why the file isn't a schedule; absent when it is. */
  error?: string;
}

/** Read a CSV schedule (a "Botanical name" column, as *Schedule as CSV* writes it) into an ad hoc palette's species (`linesFromCsv`, P3). */
export function paletteFromCsv(text: string, names: NameIndex): CsvPalette {
  const read = linesFromCsv(text, names);
  if (read.error) return { species: [], unsourced: 0, error: read.error };
  const species = new Set<string>();
  const unsourced = new Set<string>();
  for (const line of read.lines) {
    if (typeof line.plant === 'string') unsourced.add(normalizeName(line.plant));
    else species.add(line.plant.ref);
  }
  return { species: [...species].sort(), unsourced: unsourced.size };
}

/** A reference palette's name: the palette's or project's own, `Selected species` for `palette=custom`, else the ref itself. */
export function paletteRefName(ref: string, recordByKey: ReadonlyMap<string, Pick<IndexRecord, 'name'>>): string {
  return ref === 'custom' ? 'Selected species' : (recordByKey.get(ref)?.name ?? ref);
}

/**
 * Halftone dot density binning for the Atlas map (`docs/map.md#halftone-engine`).
 *
 * Pure, client-safe, dependency-free (P3). Projects are binned into a
 * pointy-top axial hexagonal grid in Web Mercator meters whose pitch snaps to
 * half-zoom tiers; each cell draws one dot, or a rosette of up to six
 * sub-dots when it holds several color categories. The output is a GeoJSON
 * `FeatureCollection` of points with `radius` and `color` for one MapLibre
 * `circle` layer, the cells for hover and drill-down, and legend metadata.
 *
 * Colors are token names (`--p-green`), never literals: the caller passes the
 * category inks it read from `content.css` and may resolve them through
 * `resolveInk` (D76).
 */

export type HalftoneEncode = 'projects' | 'quantity';
export type HalftoneColor = 'form' | 'projectType' | 'species' | 'mono';

/** A matching plant on a project's list. */
export interface HalftonePlant {
  key: string;
  quantity: number;
  form?: string;
}

/** One project in the active query, as the engine reads it. */
export interface HalftoneProject {
  key: string;
  lon: number;
  lat: number;
  projectType?: string;
  /** The project's matching plants (its whole list when no plant filter is active). */
  plants?: HalftonePlant[];
}

export interface HalftoneRadii {
  /** `--map-halftone-radius-min`. */
  min: number;
  /** `--map-halftone-radius-max`. */
  max: number;
  /** `--map-halftone-rosette-max`. */
  rosetteMax: number;
  /** Width of the knockout stroke around rosette sub-dots (`0.75px`). */
  stroke: number;
}

export interface HalftoneOptions {
  /** Current map zoom; binning uses its tier (`tierZoom`). */
  zoom: number;
  encode: HalftoneEncode;
  color: HalftoneColor;
  /** Category id → ink token, in vocabulary order (form or project type accents from `content.css`). */
  inks?: Record<string, string>;
  /** Explicitly selected species keys, for `color: 'species'`. */
  species?: readonly string[];
  /** Ink tokens assigned to selected species in sorted key order. */
  speciesInks?: readonly string[];
  /** Fallback ink token (`--map-halftone-neutral`). */
  neutral?: string;
  radii?: Partial<HalftoneRadii>;
  /** Token → color literal; without it `color` is the token name. */
  resolveInk?: (token: string) => string;
}

export interface HalftoneDotProps {
  /** Cell id, `q,r` in the tier's axial grid. */
  cell: string;
  category: string;
  ink: string;
  color: string;
  /** Circle radius in px. */
  radius: number;
  /** Knockout stroke width in px (0 on a single dot). */
  stroke: number;
  value: number;
}

export interface HalftoneFeature {
  type: 'Feature';
  geometry: { type: 'Point'; coordinates: [number, number] };
  properties: HalftoneDotProps;
}

export interface HalftoneCategoryValue {
  id: string;
  ink: string;
  /** Distinct projects in the cell carrying this category. */
  projects: number;
  /** Sum of matching plant quantities in this category. */
  quantity: number;
}

export interface HalftoneCell {
  id: string;
  center: [number, number];
  /** Project keys in the cell, sorted. */
  projects: string[];
  quantity: number;
  /** The encoded value (project count or quantity). */
  value: number;
  /** Categories drawn, in rosette order. */
  categories: HalftoneCategoryValue[];
}

export interface HalftoneLegend {
  encode: HalftoneEncode;
  color: HalftoneColor;
  /** Value drawn at `radius-max`. */
  vmax: number;
  /** Whether `vmax` is the 98th-percentile cap rather than the largest cell. */
  capped: boolean;
  /** Graduated scale: min, mid, max sample values with their radii. */
  samples: { value: number; radius: number }[];
  /** Categories present in the field, in vocabulary order, with totals. */
  categories: HalftoneCategoryValue[];
  /** Matching projects with a location ("Based on N matching projects"). */
  projects: number;
  tierZoom: number;
  /** Cell pitch in Web Mercator meters. */
  pitchMeters: number;
}

export interface HalftoneResult {
  features: { type: 'FeatureCollection'; features: HalftoneFeature[] };
  cells: HalftoneCell[];
  legend: HalftoneLegend;
}

/** On-screen pitch, in px, at the start of each tier; it grows to √2× by the next (D76). */
export const PITCH_PX = 22;
/** White space kept between the drawings of adjacent cells, in px. */
export const CELL_GAP_PX = 2;
/** Tiers are this many zoom levels apart; two steps halve the geographic pitch per zoom level. */
export const TIER_STEP = 0.5;
export const TIER_MIN = 0;
/** At zoom 10 and beyond the grid stays at ~1.25 km. */
export const TIER_MAX = 10;
/** MapLibre's tile size. */
export const TILE_PX = 512;
/** Most dots a rosette draws; more categories fold the smallest into `OTHER`. */
export const ROSETTE_MAX_DOTS = 6;
/** Category id for neutral ink: species beyond the selected six, plants with no form, folded categories. */
export const OTHER = '_other';
/** Category id in `mono` mode. */
export const MONO = '_all';
export const DEFAULT_RADII: HalftoneRadii = { min: 2.5, max: 9, rosetteMax: 5.5, stroke: 0.75 };
export const DEFAULT_NEUTRAL = '--map-halftone-neutral';
/** Accent order for selected species: the six most distinct of the eight. */
export const DEFAULT_SPECIES_INKS = ['--p-blue', '--p-vermillion', '--p-green', '--p-purple', '--p-ochre', '--p-magenta'];
/** The cap applies when the largest cell is more than this many times the 98th percentile. */
export const OUTLIER_RATIO = 2;

const R = 6378137;
const CIRCUMFERENCE = 2 * Math.PI * R;
const MAX_LAT = 85.0511287798;

export function tierZoom(zoom: number): number {
  const z = Number.isFinite(zoom) ? zoom : TIER_MIN;
  return Math.min(TIER_MAX, Math.max(TIER_MIN, Math.floor(z / TIER_STEP) * TIER_STEP));
}

/** Web Mercator meters per screen px at a zoom. */
export function metersPerPixel(zoom: number): number {
  return CIRCUMFERENCE / (TILE_PX * 2 ** zoom);
}

/** Cell pitch (center-to-center of neighbors) in Web Mercator meters for a zoom's tier. */
export function pitchMeters(zoom: number): number {
  return PITCH_PX * metersPerPixel(tierZoom(zoom));
}

export function project(lon: number, lat: number): [number, number] {
  const phi = (Math.max(-MAX_LAT, Math.min(MAX_LAT, lat)) * Math.PI) / 180;
  return [(R * lon * Math.PI) / 180, R * Math.log(Math.tan(Math.PI / 4 + phi / 2))];
}

export function unproject(x: number, y: number): [number, number] {
  return [(x / R) * (180 / Math.PI), (2 * Math.atan(Math.exp(y / R)) - Math.PI / 2) * (180 / Math.PI)];
}

/** Axial `[q, r]` of the pointy-top hex holding Mercator `(x, y)`, for a pitch in meters. */
export function hexAt(x: number, y: number, pitch: number): [number, number] {
  const size = pitch / Math.sqrt(3);
  const fq = ((Math.sqrt(3) / 3) * x - y / 3) / size;
  const fr = ((2 / 3) * y) / size;
  const fs = -fq - fr;
  let q = Math.round(fq);
  let r = Math.round(fr);
  const s = Math.round(fs);
  const dq = Math.abs(q - fq);
  const dr = Math.abs(r - fr);
  const ds = Math.abs(s - fs);
  if (dq > dr && dq > ds) q = -r - s;
  else if (dr > ds) r = -q - s;
  return [q + 0, r + 0];
}

/** Mercator center of axial cell `[q, r]`. */
export function hexCenter(q: number, r: number, pitch: number): [number, number] {
  const size = pitch / Math.sqrt(3);
  return [size * Math.sqrt(3) * (q + r / 2), size * 1.5 * r];
}

/** `r = r_min + (r_max − r_min) × √(v / v_max)`, clamped to `[r_min, r_max]`: area, not radius, tracks the value. */
export function scaleRadius(v: number, vmax: number, rmin: number, rmax: number): number {
  if (!(vmax > 0) || !(v > 0)) return rmin;
  return rmin + (rmax - rmin) * Math.sqrt(Math.min(1, v / vmax));
}

export interface RosetteLayout {
  /** Sub-dot offsets in px, x east and y north, in slot order. */
  offsets: [number, number][];
  /** Largest sub-dot radius (fill, without stroke) a slot holds. */
  slot: number;
}

/**
 * Fixed slots for an `n`-dot rosette (2–6) that fit, strokes included, in a
 * circle of radius `fit` px: a pair, triangle, diamond, or pentagon ring, or
 * a center and a ring of five. Ring dots start at the top (a pair at the
 * left) and run clockwise; stroked dots touch at most.
 */
export function rosetteLayout(n: number, fit: number, radii: HalftoneRadii): RosetteLayout {
  const ring = n === 6 ? 5 : n;
  const sin = Math.sin(Math.PI / ring);
  // e = stroked radius. Ring: chord 2d·sin(π/m) ≥ 2e. Center + ring: d ≥ 2e too.
  const dPerE = n === 6 ? Math.max(2, 1 / sin) : 1 / sin;
  const e = Math.min(fit / (dPerE + 1), radii.rosetteMax + radii.stroke);
  const d = dPerE * e;
  const start = n === 2 ? 180 : 90;
  const offsets: [number, number][] = n === 6 ? [[0, 0]] : [];
  for (let k = 0; k < ring; k++) {
    const a = ((start - (k * 360) / ring) * Math.PI) / 180;
    offsets.push([d * Math.cos(a), d * Math.sin(a)]);
  }
  return { offsets, slot: e - radii.stroke };
}

/** Default encoding: quantity when plant filters or species are active. */
export function defaultEncode(plantFilterActive: boolean): HalftoneEncode {
  return plantFilterActive ? 'quantity' : 'projects';
}

/** Default color mode: species for 2–6 chips, form under plant filters, else project type. */
export function defaultColor(plantFilterActive: boolean, speciesCount: number): HalftoneColor {
  if (speciesCount >= 2 && speciesCount <= ROSETTE_MAX_DOTS) return 'species';
  return plantFilterActive ? 'form' : 'projectType';
}

/** The Atlas map's display mode (`map` URL parameter): discrete pins, or the halftone field. */
export type MapMode = 'pins' | 'halftone';

/** What the Atlas map draws: its mode, and the halftone's encoding and color mode. */
export interface HalftoneView {
  mode: MapMode;
  encode: HalftoneEncode;
  color: HalftoneColor;
}

const ENCODES: readonly HalftoneEncode[] = ['projects', 'quantity'];
const COLORS: readonly HalftoneColor[] = ['form', 'projectType', 'species', 'mono'];

/**
 * The map display a query's URL parameters ask for (`map`, `encode`,
 * `color`), each falling back to its default for the query when absent or
 * unknown. `species` with no species selected has nothing to color by, so it
 * falls back too.
 */
export function halftoneView(extra: Readonly<Record<string, string | undefined>>, plantFilterActive: boolean, speciesCount: number): HalftoneView {
  const encode = ENCODES.includes(extra.encode as HalftoneEncode) ? (extra.encode as HalftoneEncode) : defaultEncode(plantFilterActive);
  let color = COLORS.includes(extra.color as HalftoneColor) ? (extra.color as HalftoneColor) : defaultColor(plantFilterActive, speciesCount);
  if (color === 'species' && speciesCount === 0) color = defaultColor(plantFilterActive, speciesCount);
  return { mode: extra.map === 'halftone' ? 'halftone' : 'pins', encode, color };
}

/**
 * The URL parameters with part of the map display changed. A value equal to
 * its default for the query is left out, so `map` appears only as
 * `halftone`, and `encode` and `color` only when they differ from the
 * defaults.
 */
export function withHalftoneView(
  extra: Readonly<Record<string, string>>,
  change: Partial<HalftoneView>,
  plantFilterActive: boolean,
  speciesCount: number,
): Record<string, string> {
  const next = { ...halftoneView(extra, plantFilterActive, speciesCount), ...change };
  const out: Record<string, string> = { ...extra };
  const put = (k: string, v: string, def: string) => {
    if (v === def) delete out[k];
    else out[k] = v;
  };
  put('map', next.mode, 'pins');
  put('encode', next.encode, defaultEncode(plantFilterActive));
  put('color', next.color, defaultColor(plantFilterActive, speciesCount));
  return out;
}

/** 98th percentile (nearest rank) of ascending values. */
function p98(sorted: number[]): number {
  return sorted[Math.max(0, Math.ceil(0.98 * sorted.length) - 1)];
}

interface Acc {
  projects: Set<string>;
  quantity: number;
}

function projectQuantity(p: HalftoneProject): number {
  let q = 0;
  for (const pl of p.plants ?? []) q += pl.quantity > 0 ? pl.quantity : 0;
  return q;
}

/**
 * Bin projects into the halftone field for a zoom, encoding, and color mode.
 * Projects without a finite location are skipped. Deterministic: the same
 * input gives the same output whatever the project order.
 */
export function binHalftone(projects: readonly HalftoneProject[], options: HalftoneOptions): HalftoneResult {
  const radii: HalftoneRadii = { ...DEFAULT_RADII, ...options.radii };
  const neutral = options.neutral ?? DEFAULT_NEUTRAL;
  const resolve = options.resolveInk ?? ((t: string) => t);
  const inks = options.inks ?? {};
  const tz = tierZoom(options.zoom);
  const mpp = metersPerPixel(tz);
  const pitch = PITCH_PX * mpp;
  const fit = PITCH_PX / 2 - CELL_GAP_PX / 2;
  const rmax = Math.min(radii.max, fit);

  // Category ids, inks, and rank order.
  const order: string[] = [];
  const inkOf = new Map<string, string>();
  if (options.color === 'species') {
    const chosen = [...new Set(options.species ?? [])].sort();
    const seq = options.speciesInks ?? DEFAULT_SPECIES_INKS;
    chosen.slice(0, Math.min(ROSETTE_MAX_DOTS, seq.length)).forEach((k, i) => {
      order.push(k);
      inkOf.set(k, seq[i]);
    });
  } else if (options.color !== 'mono') {
    for (const [id, ink] of Object.entries(inks)) {
      order.push(id);
      inkOf.set(id, ink);
    }
  }
  order.push(OTHER, MONO);
  inkOf.set(OTHER, neutral);
  inkOf.set(MONO, neutral);
  const rank = new Map(order.map((id, i) => [id, i]));
  const ink = (id: string) => inkOf.get(id) ?? neutral;

  const plantCategory = (pl: HalftonePlant): string => {
    if (options.color === 'species') return inkOf.has(pl.key) && pl.key !== OTHER ? pl.key : OTHER;
    return pl.form && inkOf.has(pl.form) ? pl.form : OTHER;
  };

  // Bin.
  const cells = new Map<string, { q: number; r: number; projects: Set<string>; quantity: number; cats: Map<string, Acc> }>();
  let located = 0;
  for (const p of projects) {
    if (!Number.isFinite(p.lon) || !Number.isFinite(p.lat)) continue;
    located++;
    const [x, y] = project(p.lon, p.lat);
    const [q, r] = hexAt(x, y, pitch);
    const id = `${q},${r}`;
    let cell = cells.get(id);
    if (!cell) cells.set(id, (cell = { q, r, projects: new Set(), quantity: 0, cats: new Map() }));
    cell.projects.add(p.key);
    cell.quantity += projectQuantity(p);
    const add = (cat: string, qty: number) => {
      let a = cell!.cats.get(cat);
      if (!a) cell!.cats.set(cat, (a = { projects: new Set(), quantity: 0 }));
      a.projects.add(p.key);
      a.quantity += qty > 0 ? qty : 0;
    };
    if (options.color === 'mono') add(MONO, projectQuantity(p));
    else if (options.color === 'projectType') add(p.projectType && inkOf.has(p.projectType) ? p.projectType : OTHER, projectQuantity(p));
    else if (!p.plants?.length) add(OTHER, 0);
    else for (const pl of p.plants) add(plantCategory(pl), pl.quantity);
  }

  const metric = (a: { projects: Set<string> | string[]; quantity: number }) =>
    options.encode === 'quantity' ? a.quantity : a.projects instanceof Set ? a.projects.size : a.projects.length;

  // Value scale over cell totals, with the gentle 98th-percentile cap.
  const ids = [...cells.keys()].sort((a, b) => {
    const [qa, ra] = a.split(',').map(Number);
    const [qb, rb] = b.split(',').map(Number);
    return rb - ra || qa - qb;
  });
  const totals = ids.map((id) => metric(cells.get(id)!)).sort((a, b) => a - b);
  const largest = totals.length ? totals[totals.length - 1] : 0;
  let vmax = largest;
  let capped = false;
  if (options.encode === 'quantity' && totals.length) {
    const cap = p98(totals);
    if (cap > 0 && largest > OUTLIER_RATIO * cap) {
      vmax = cap;
      capped = true;
    }
  }

  const features: HalftoneFeature[] = [];
  const outCells: HalftoneCell[] = [];
  const legendCats = new Map<string, Acc>();
  const layouts = new Map<number, RosetteLayout>();

  for (const id of ids) {
    const c = cells.get(id)!;
    let cats = [...c.cats.entries()].map(([cid, a]) => ({ cid, a }));
    const byRank = (x: { cid: string; a: Acc }, y: { cid: string; a: Acc }) =>
      metric(y.a) - metric(x.a) || (rank.get(x.cid) ?? 0) - (rank.get(y.cid) ?? 0);
    if (cats.length > ROSETTE_MAX_DOTS) {
      const named = cats.filter((k) => k.cid !== OTHER).sort(byRank);
      const keep = named.slice(0, ROSETTE_MAX_DOTS - 1);
      const fold: Acc = { projects: new Set(), quantity: 0 };
      for (const k of cats) {
        if (keep.includes(k)) continue;
        for (const pk of k.a.projects) fold.projects.add(pk);
        fold.quantity += k.a.quantity;
      }
      cats = [...keep, { cid: OTHER, a: fold }];
    }
    for (const { cid, a } of cats) {
      let l = legendCats.get(cid);
      if (!l) legendCats.set(cid, (l = { projects: new Set(), quantity: 0 }));
      for (const pk of a.projects) l.projects.add(pk);
      l.quantity += a.quantity;
    }
    // Rosette order: the largest at the center of a six, the ring clockwise by vocabulary order.
    const vocab = (x: { cid: string }, y: { cid: string }) => (rank.get(x.cid) ?? 0) - (rank.get(y.cid) ?? 0);
    let ordered = [...cats].sort(vocab);
    if (ordered.length === ROSETTE_MAX_DOTS) {
      const big = [...cats].sort(byRank)[0];
      ordered = [big, ...ordered.filter((k) => k !== big)];
    }

    const [cx, cy] = hexCenter(c.q, c.r, pitch);
    const center = unproject(cx, cy);
    const cellValue = metric(c);
    const dot = (coords: [number, number], cid: string, radius: number, stroke: number, value: number) =>
      features.push({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: coords },
        properties: { cell: id, category: cid, ink: ink(cid), color: resolve(ink(cid)), radius, stroke, value },
      });

    if (ordered.length === 1) {
      dot(center, ordered[0].cid, scaleRadius(cellValue, vmax, radii.min, rmax), 0, cellValue);
    } else {
      let layout = layouts.get(ordered.length);
      if (!layout) layouts.set(ordered.length, (layout = rosetteLayout(ordered.length, fit, radii)));
      const slot = layout.slot;
      ordered.forEach(({ cid, a }, i) => {
        const [ox, oy] = layout!.offsets[i];
        const v = metric(a);
        const radius = scaleRadius(v, vmax, Math.min(radii.min, slot), slot);
        dot(unproject(cx + ox * mpp, cy + oy * mpp), cid, radius, radii.stroke, v);
      });
    }
    outCells.push({
      id,
      center,
      projects: [...c.projects].sort(),
      quantity: c.quantity,
      value: cellValue,
      categories: ordered.map(({ cid, a }) => ({ id: cid, ink: ink(cid), projects: a.projects.size, quantity: a.quantity })),
    });
  }

  // Legend: min, mid (a quarter of the max, half its radius span), max.
  const samples: { value: number; radius: number }[] = [];
  if (totals.length) {
    const min = Math.max(totals.find((v) => v > 0) ?? 0, options.encode === 'projects' ? 1 : 0);
    const top = Math.round(vmax);
    const mid = Math.round(vmax / 4);
    for (const v of [min, mid, top]) {
      if (v > 0 && v >= min && v <= top && !samples.some((s) => s.value === v)) samples.push({ value: v, radius: scaleRadius(v, vmax, radii.min, rmax) });
    }
  }
  const categories = [...legendCats.entries()]
    .sort(([a], [b]) => (rank.get(a) ?? 0) - (rank.get(b) ?? 0))
    .map(([cid, a]) => ({ id: cid, ink: ink(cid), projects: a.projects.size, quantity: a.quantity }));

  return {
    features: { type: 'FeatureCollection', features },
    cells: outCells,
    legend: { encode: options.encode, color: options.color, vmax, capped, samples, categories, projects: located, tierZoom: tz, pitchMeters: pitch },
  };
}

/* Legend and cell interaction (`docs/map.md#halftone-legend-and-cells`). */

/** A cell lists its projects in a popover up to this many; past it, at a low zoom, a click zooms in a tier (D78). */
export const CELL_LIST_MAX = 6;
/** Tiers below this are the "low zoom" at which a crowded cell zooms in rather than listing (a cell is ≈5 km across at 8). */
export const CELL_ZOOM_BELOW = 8;

/** The unit a value counts: `projects` or `plants`, singular for 1. */
export function valueUnit(encode: HalftoneEncode, n: number): string {
  if (encode === 'projects') return n === 1 ? 'project' : 'projects';
  return n === 1 ? 'plant' : 'plants';
}

const fmt = (n: number) => Math.round(n).toLocaleString('en-US');

/** The graduated scale's labels: exact integers, the largest with its unit (`1`, `4`, `12 projects`). */
export function legendSampleLabels(legend: Pick<HalftoneLegend, 'samples' | 'encode'>): string[] {
  return legend.samples.map((s, i) => (i === legend.samples.length - 1 ? `${fmt(s.value)} ${valueUnit(legend.encode, s.value)}` : fmt(s.value)));
}

/** The sample-size line (D65, D67): *Based on N matching projects entered*. */
export function legendSampleLine(legend: Pick<HalftoneLegend, 'projects'>): string {
  return `Based on ${fmt(legend.projects)} matching ${legend.projects === 1 ? 'project' : 'projects'} entered`;
}

/** The outlier note, when the quantity scale is capped at its 98th percentile; otherwise none. */
export function legendCapNote(legend: Pick<HalftoneLegend, 'capped' | 'vmax' | 'encode'>): string | undefined {
  if (!legend.capped) return undefined;
  return `Cells above ${fmt(legend.vmax)} ${valueUnit(legend.encode, legend.vmax)} draw at the largest size.`;
}

/** A cell's breakdown by color category: plant quantities when the cell lists any, else project counts. */
export interface CellBreakdown {
  projects: number;
  /** What each row counts. */
  unit: 'plants' | 'projects';
  rows: { id: string; ink: string; value: number }[];
}

export function cellBreakdown(cell: HalftoneCell): CellBreakdown {
  const unit = cell.quantity > 0 ? 'plants' : 'projects';
  return {
    projects: cell.projects.length,
    unit,
    // A single-ink row counting projects only repeats the head count.
    rows: cell.categories.filter((c) => unit === 'plants' || c.id !== MONO).map((c) => ({ id: c.id, ink: c.ink, value: unit === 'plants' ? c.quantity : c.projects })),
  };
}

/** A category's label in a cell's breakdown: the single ink reads as its unit (`1,200 plants`). */
export function rowLabel(id: string, unit: CellBreakdown['unit'], label: (category: string) => string): string {
  return id === MONO ? unit : label(id);
}

/** The breakdown as one line: *6 projects · 420 Tree · 310 Shrub*. */
export function cellSummary(cell: HalftoneCell, label: (category: string) => string): string {
  const b = cellBreakdown(cell);
  const head = `${fmt(b.projects)} ${b.projects === 1 ? 'project' : 'projects'}`;
  return [head, ...b.rows.map((r) => `${fmt(r.value)} ${rowLabel(r.id, b.unit, label)}`)].join(' · ');
}

/** A lookup of the binned cell under a point; the whole hexagon is the target, not just its dots. */
export function cellLookup(result: Pick<HalftoneResult, 'cells' | 'legend'>): (lon: number, lat: number) => HalftoneCell | undefined {
  const byId = new Map(result.cells.map((c) => [c.id, c]));
  const pitch = result.legend.pitchMeters;
  return (lon, lat) => {
    if (!Number.isFinite(lon) || !Number.isFinite(lat) || !byId.size) return undefined;
    const [x, y] = project(lon, lat);
    const [q, r] = hexAt(x, y, pitch);
    return byId.get(`${q},${r}`);
  };
}

export type CellDrillDown = { action: 'list' } | { action: 'zoom'; zoom: number; center: [number, number] };

/**
 * What a click on a cell does (D78): at a low zoom, a cell holding more than
 * `CELL_LIST_MAX` projects at more than one location zooms in one tier on
 * the cell; any other cell opens the popover listing its projects, so a
 * reader is never left in an aggregate.
 */
export function cellDrillDown(cell: HalftoneCell, locate: (key: string) => readonly [number, number] | undefined, tier: number): CellDrillDown {
  const tz = tierZoom(tier);
  if (cell.projects.length <= CELL_LIST_MAX || tz >= CELL_ZOOM_BELOW) return { action: 'list' };
  const places = new Set<string>();
  for (const k of cell.projects) {
    const p = locate(k);
    if (p) places.add(`${p[0]},${p[1]}`);
  }
  if (places.size < 2) return { action: 'list' };
  return { action: 'zoom', zoom: Math.min(TIER_MAX, tz + TIER_STEP), center: cell.center };
}

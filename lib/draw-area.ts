/**
 * The Drawn area tool's draft (`docs/map.md#drawn-area`): the corners placed
 * so far while a polygon or rectangle is being drawn, and what each step of
 * the drawing does to them. Pure and client-safe; `MapView` keeps the draft
 * in screen and map coordinates and asks these functions what a click, a key,
 * or a drag means, so the rules are tested without a map (P3).
 */
import { AREA_MAX_VERTICES, AREA_MIN_VERTICES, normalizeRing, type LonLat, type Ring } from './spatial';

export type DrawMode = 'polygon' | 'rectangle';

/** A corner as placed: where it is on the map, and where it was on screen. */
export interface DraftVertex {
  lonLat: LonLat;
  px: [number, number];
}

/** Pixels within which a pointer snaps to the first corner to close the loop. */
export const SNAP_PX = 10;
/** Pixels within which a click on the last corner places nothing (the two clicks of a double-click). */
export const REPEAT_PX = 4;
/** Pixels a rectangle drag must cover on each axis to count. */
export const MIN_DRAG_PX = 4;

function near(a: [number, number], b: [number, number], px: number): boolean {
  return Math.hypot(a[0] - b[0], a[1] - b[1]) <= px;
}

/** Whether a pointer at `px` snaps to the draft's first corner, closing the loop: there must be enough corners to close. */
export function snapsToStart(draft: readonly DraftVertex[], px: [number, number]): boolean {
  return draft.length >= AREA_MIN_VERTICES && near(draft[0].px, px, SNAP_PX);
}

export type ClickResult =
  | { kind: 'add'; draft: DraftVertex[] }
  | { kind: 'close'; ring: Ring }
  | { kind: 'ignore'; reason: 'repeat' | 'full' };

/**
 * What a click at a point does to a polygon draft: close it, when it snaps to
 * the first corner; nothing, when it repeats the last corner or the draft
 * already holds the most corners an area may; otherwise add a corner.
 */
export function clickVertex(draft: readonly DraftVertex[], v: DraftVertex): ClickResult {
  if (snapsToStart(draft, v.px)) {
    const ring = finishDraft(draft);
    if (ring) return { kind: 'close', ring };
  }
  const last = draft[draft.length - 1];
  if (last && near(last.px, v.px, REPEAT_PX)) return { kind: 'ignore', reason: 'repeat' };
  if (draft.length >= AREA_MAX_VERTICES) return { kind: 'ignore', reason: 'full' };
  return { kind: 'add', draft: [...draft, v] };
}

/** The draft without its last corner (Backspace). */
export function undoVertex(draft: readonly DraftVertex[]): DraftVertex[] {
  return draft.slice(0, -1);
}

/** The ring a draft closes into (double-click, Enter, or a snap), or `undefined` if it isn't an area yet. */
export function finishDraft(draft: readonly DraftVertex[]): Ring | undefined {
  return normalizeRing(draft.map((v) => v.lonLat));
}

/** The four-corner ring a rectangle drag between two corners draws, or `undefined` if the drag was too small to mean one. */
export function rectangleRing(a: DraftVertex, b: DraftVertex): Ring | undefined {
  if (Math.abs(a.px[0] - b.px[0]) < MIN_DRAG_PX || Math.abs(a.px[1] - b.px[1]) < MIN_DRAG_PX) return undefined;
  const [w, e] = [Math.min(a.lonLat[0], b.lonLat[0]), Math.max(a.lonLat[0], b.lonLat[0])];
  const [s, n] = [Math.min(a.lonLat[1], b.lonLat[1]), Math.max(a.lonLat[1], b.lonLat[1])];
  return normalizeRing([
    [w, s],
    [e, s],
    [e, n],
    [w, n],
  ]);
}

/**
 * The draft as GeoJSON for the map's draft layers: the corners (the first
 * marked `snap` when the pointer would close the loop on it), and the path
 * through them to the pointer, when there is one.
 */
export function draftFeatures(draft: readonly DraftVertex[], pointer?: { lonLat: LonLat; snap: boolean }) {
  const corners = draft.map((v, i) => ({
    type: 'Feature' as const,
    properties: { first: i === 0, snap: i === 0 && Boolean(pointer?.snap) },
    geometry: { type: 'Point' as const, coordinates: v.lonLat },
  }));
  const path = draft.map((v) => v.lonLat);
  if (pointer && draft.length) path.push(pointer.snap ? draft[0].lonLat : pointer.lonLat);
  const line =
    path.length >= 2 ? [{ type: 'Feature' as const, properties: {}, geometry: { type: 'LineString' as const, coordinates: path } }] : [];
  return { type: 'FeatureCollection' as const, features: [...line, ...corners] };
}

/** A ring as a closed GeoJSON polygon, for drawing the active area. */
export function ringFeature(ring: Ring | undefined) {
  if (!ring) return { type: 'FeatureCollection' as const, features: [] };
  return {
    type: 'FeatureCollection' as const,
    features: [{ type: 'Feature' as const, properties: {}, geometry: { type: 'Polygon' as const, coordinates: [[...ring, ring[0]]] } }],
  };
}

/**
 * West/south/east/north typed in the Filters rail as a four-corner ring, or a
 * reason it isn't one: a value that isn't a number, out of range, or a box
 * with no width or height.
 */
export function boundsInputRing(input: { west: string; south: string; east: string; north: string }): { ring: Ring } | { error: string } {
  const [w, s, e, n] = [input.west, input.south, input.east, input.north].map((x) => (x.trim() === '' ? NaN : Number(x)));
  if (![w, s, e, n].every(Number.isFinite)) return { error: 'Enter all four edges as numbers (degrees).' };
  if ([w, e].some((x) => x < -180 || x > 180) || [s, n].some((y) => y < -90 || y > 90)) return { error: 'Longitudes run from −180 to 180 and latitudes from −90 to 90.' };
  if (w >= e) return { error: 'West must be less than east.' };
  if (s >= n) return { error: 'South must be less than north.' };
  const ring = normalizeRing([
    [w, s],
    [e, s],
    [e, n],
    [w, n],
  ]);
  return ring ? { ring } : { error: 'That box is too small to hold an area.' };
}

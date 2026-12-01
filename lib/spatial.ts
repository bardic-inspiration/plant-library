/**
 * Drawn-area geometry and its URL form for the Atlas (`docs/site.md#atlas`).
 *
 * Pure and client-safe, shared by `queryAtlas`, facet counts, the map, and
 * tests (P3). A ring is a list of `[lon, lat]` vertices without the repeated
 * closing vertex; a rectangle is its four corners, so one code path handles
 * both.
 */
export type LonLat = [number, number];
export type Ring = LonLat[];

/** Decimal places a coordinate keeps in the URL: about 10 m. */
export const AREA_DECIMALS = 4;
/** Fewest and most vertices a drawn area may hold. */
export const AREA_MIN_VERTICES = 3;
export const AREA_MAX_VERTICES = 64;

/** Tolerance, in degrees, within which a point counts as on an edge: well under the URL's rounding. */
const EDGE_EPSILON = 1e-9;

function round(x: number): number {
  const f = 10 ** AREA_DECIMALS;
  const r = Math.round(x * f) / f;
  return Object.is(r, -0) ? 0 : r;
}

/** `[west, south, east, north]` of a ring. */
export function ringBounds(ring: Ring): [number, number, number, number] {
  let [w, s, e, n] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of ring) {
    if (x < w) w = x;
    if (x > e) e = x;
    if (y < s) s = y;
    if (y > n) n = y;
  }
  return [w, s, e, n];
}

function onSegment(x: number, y: number, [xi, yi]: LonLat, [xj, yj]: LonLat): boolean {
  const cross = (xj - xi) * (y - yi) - (yj - yi) * (x - xi);
  const len = Math.hypot(xj - xi, yj - yi);
  if (Math.abs(cross) > EDGE_EPSILON * Math.max(len, 1)) return false;
  return (
    x >= Math.min(xi, xj) - EDGE_EPSILON &&
    x <= Math.max(xi, xj) + EDGE_EPSILON &&
    y >= Math.min(yi, yj) - EDGE_EPSILON &&
    y <= Math.max(yi, yj) + EDGE_EPSILON
  );
}

/**
 * Whether `(lon, lat)` lies inside the ring or on its boundary. A bounding-box
 * test rejects most points first; points on an edge or vertex pass; elsewhere
 * the even-odd ray-casting rule decides, so a self-intersecting ring's
 * doubly-wound lobes count as outside.
 */
export function pointInPolygon(lon: number, lat: number, ring: Ring): boolean {
  if (ring.length < AREA_MIN_VERTICES || !Number.isFinite(lon) || !Number.isFinite(lat)) return false;
  const [w, s, e, n] = ringBounds(ring);
  if (lon < w - EDGE_EPSILON || lon > e + EDGE_EPSILON || lat < s - EDGE_EPSILON || lat > n + EDGE_EPSILON) return false;
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    if (onSegment(lon, lat, ring[j], ring[i])) return true;
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Twice the signed area of a ring (shoelace); zero for a degenerate ring. */
function doubleArea(ring: Ring): number {
  let a = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) a += ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1];
  return a;
}

/**
 * A ring rounded to the URL's precision, with consecutive repeats and the
 * closing vertex dropped, or `undefined` if what is left isn't a drawn area:
 * fewer than 3 or more than 64 vertices, a coordinate that isn't finite or is
 * out of range, or no area at all (every vertex on one line).
 */
export function normalizeRing(input: readonly (readonly number[])[]): Ring | undefined {
  const out: Ring = [];
  for (const v of input) {
    if (v.length !== 2) return undefined;
    const [x, y] = v;
    if (!Number.isFinite(x) || !Number.isFinite(y) || x < -180 || x > 180 || y < -90 || y > 90) return undefined;
    const p: LonLat = [round(x), round(y)];
    const last = out[out.length - 1];
    if (!last || last[0] !== p[0] || last[1] !== p[1]) out.push(p);
  }
  while (out.length > 1 && out[0][0] === out[out.length - 1][0] && out[0][1] === out[out.length - 1][1]) out.pop();
  if (out.length < AREA_MIN_VERTICES || out.length > AREA_MAX_VERTICES) return undefined;
  if (doubleArea(out) === 0) return undefined;
  return out;
}

/** Parse an `area` value (`lon,lat;lon,lat;...`); a malformed ring gives `undefined`. */
export function parseArea(value: string | null | undefined): Ring | undefined {
  if (!value) return undefined;
  const pts: number[][] = [];
  for (const part of value.split(';')) {
    if (part.trim() === '') continue;
    const xy = part.split(',');
    if (xy.length !== 2 || xy.some((s) => s.trim() === '')) return undefined;
    pts.push(xy.map(Number));
  }
  return normalizeRing(pts);
}

/** The `area` value for a ring, rounded to 4 decimals, without the closing vertex; `''` if the ring is malformed. */
export function serializeArea(ring: readonly (readonly number[])[]): string {
  const r = normalizeRing(ring);
  return r ? r.map(([x, y]) => `${x},${y}`).join(';') : '';
}

/** A `bbox` value, `west,south,east,north`, if it is a valid box: in range, with west < east and south < north. */
export function parseBbox(v: string): [number, number, number, number] | undefined {
  const n = v.split(',').map((x) => (x.trim() === '' ? NaN : Number(x)));
  if (n.length !== 4 || !n.every(Number.isFinite)) return undefined;
  const [w, s, e, nn] = n;
  if (w < -180 || e > 180 || s < -90 || nn > 90 || w >= e || s >= nn) return undefined;
  return [w, s, e, nn];
}

/** The four-corner ring of a `[west, south, east, north]` box, counter-clockwise from the south-west corner. */
export function boundsToRing([w, s, e, n]: readonly [number, number, number, number]): Ring {
  return [
    [w, s],
    [e, s],
    [e, n],
    [w, n],
  ];
}

/** A legacy v1 `bbox=w,s,e,n` value as the equivalent rectangular `area` value, or `''` if it isn't a valid box. */
export function bboxToArea(value: string | null | undefined): string {
  const b = value ? parseBbox(value) : undefined;
  return b ? serializeArea(boundsToRing(b)) : '';
}

/** A project's `[lon, lat]`, from its index card, if it has one. */
export function projectLocation(card: Record<string, unknown>): LonLat | undefined {
  const l = card.location;
  if (!Array.isArray(l) || l.length !== 2) return undefined;
  const [x, y] = l;
  return typeof x === 'number' && typeof y === 'number' && Number.isFinite(x) && Number.isFinite(y) ? [x, y] : undefined;
}

/** Whether a project's location lies in the ring; a project with no location never does (P2). */
export function projectInArea(card: Record<string, unknown>, ring: Ring): boolean {
  const loc = projectLocation(card);
  return loc ? pointInPolygon(loc[0], loc[1], ring) : false;
}

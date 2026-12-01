import { describe, expect, it } from 'vitest';
import { Color, validateStyleMin } from '@maplibre/maplibre-gl-style-spec';
import Supercluster from 'supercluster';
import site from '../config/site.json' with { type: 'json' };
import vocab from '../config/vocab.json' with { type: 'json' };
import { buildData } from '../lib/build-data';
import { contrast } from '../lib/contrast';
import { deriveGeo } from '../lib/derive';
import { loadGeo, statesBbox } from '../lib/geo-load';
import { glyphRanges, loadGlyphFont } from '../lib/glyph-fonts';
import { decodeRange, GLYPH_BUFFER } from '../lib/glyphs';
import { projectFeatures } from '../lib/map-data';
import { BOX_LAYERS, BOX_SOURCE, CLUSTER, DRAFT_SOURCE, HALFTONE_KEY, HALFTONE_LAYERS, HALFTONE_SOURCE, HIGHLIGHT_SOURCE, NATIVE_SOURCE, PALETTE_SOURCE, PROJECT_SOURCE, SELECTION_SOURCE, type HalftoneMeta } from '../lib/map-style';
import { formTokens, loadTokens, mapFonts, mapStyleFor, mapTokens, projectTypeTokens } from '../lib/map-style-load';
import { binHalftone } from '../lib/halftone';
import { FIXTURES, ROOT } from './helpers';

const opts = { base: site.base, basemap: site.basemap.file };
const tokens = loadTokens(ROOT);
const t = mapTokens(tokens);

/** Every string in the style a CSS color parser accepts, with where it is. */
function literalColors(v: unknown, path = ''): string[] {
  if (typeof v === 'string') return Color.parse(v) ? [`${path}: ${v}`] : [];
  if (Array.isArray(v)) return v.flatMap((x, i) => literalColors(x, `${path}[${i}]`));
  if (v && typeof v === 'object') return Object.entries(v).flatMap(([k, x]) => literalColors(x, path ? `${path}.${k}` : k));
  return [];
}

/** Every value under a paint `*-color` key, flattened out of expressions. */
function colorSlots(style: ReturnType<typeof mapStyleFor>): unknown[] {
  const out: unknown[] = [];
  const leaves = (v: unknown): unknown[] => (Array.isArray(v) ? v.flatMap(leaves) : [v]);
  for (const l of style.layers) for (const [k, v] of Object.entries((l as { paint?: Record<string, unknown> }).paint ?? {})) if (k.endsWith('-color')) out.push(...leaves(v));
  return out;
}

describe('the map style', () => {
  // The token reader hands back sentinels, so any color the builder didn't take from a token stands out.
  const sentinel = { color: (n: string) => `token(${n})`, num: t.num };
  const traced = mapStyleFor(ROOT, { ...opts, tokens: sentinel });

  it('is a valid MapLibre style, with and without the basemap', () => {
    expect(validateStyleMin(mapStyleFor(ROOT, opts))).toEqual([]);
    expect(validateStyleMin(mapStyleFor(ROOT, { ...opts, publicDir: '/nonexistent' }))).toEqual([]);
  });

  it('takes every color from a token', () => {
    expect(literalColors(traced)).toEqual([]);
    const slots = colorSlots(traced).filter((v) => typeof v === 'string' && v.startsWith('token('));
    expect(slots.length).toBeGreaterThan(10);
  });

  it('the check catches a literal color', () => {
    const bad = structuredClone(traced);
    (bad.layers[0] as { paint: Record<string, unknown> }).paint['background-color'] = '#ff0000';
    (bad.layers.at(-1) as { paint: Record<string, unknown> }).paint['circle-stroke-color'] = ['match', ['get', 'projectType'], 'park', 'green', 'token(--p-black)'];
    expect(literalColors(bad)).toHaveLength(2);
  });

  it('resolves to the token files’ values', () => {
    const style = mapStyleFor(ROOT, opts);
    expect((style.layers[0] as { paint: Record<string, unknown> }).paint['background-color']).toBe(t.color('--map-land'));
    const values = new Set([...tokens.keys()].map((k) => { try { return t.color(k); } catch { return ''; } }));
    for (const c of colorSlots(style).filter((v) => typeof v === 'string' && Color.parse(v))) expect(values.has(c as string), String(c)).toBe(true);
  });

  it('colors every project type by its accent token', () => {
    const types = projectTypeTokens(ROOT);
    expect(types.map((x) => x.id).sort()).toEqual(vocab.projectType.map((x) => x.id).sort());
    const points = JSON.stringify(traced.layers.find((l) => l.id === 'project-points'));
    for (const x of types) expect(points).toContain(`token(${x.token})`);
  });

  it('includes the basemap only when the extract is published', () => {
    expect(Object.keys(mapStyleFor(ROOT, opts).sources)).toContain('basemap');
    const bare = mapStyleFor(ROOT, { ...opts, publicDir: '/nonexistent' });
    const own = [BOX_SOURCE, DRAFT_SOURCE, HALFTONE_SOURCE, HIGHLIGHT_SOURCE, NATIVE_SOURCE, PALETTE_SOURCE, PROJECT_SOURCE, SELECTION_SOURCE];
    expect(Object.keys(bare.sources).sort()).toEqual(own.sort());
    expect(bare.layers.every((l) => !('source' in l) || own.includes(l.source))).toBe(true);
  });

  it('credits OpenStreetMap on the basemap source', () => {
    expect(JSON.stringify(mapStyleFor(ROOT, opts).sources.basemap)).toContain('OpenStreetMap');
  });

  it('labels are readable: text on land and water, and cluster counts, at 4.5:1', () => {
    for (const [fg, bg] of [['--map-label', '--map-land'], ['--map-label', '--map-water'], ['--map-label-strong', '--map-water'], ['--map-cluster-text', '--map-cluster']]) {
      expect(contrast(t.color(fg), t.color(bg)), `${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('names font stacks that build:map writes glyphs for', () => {
    const f = mapFonts(tokens);
    expect([f.regular, f.strong]).toEqual(['Montserrat Regular', 'Montserrat SemiBold']);
    const used = new Set(JSON.stringify(traced).match(/Montserrat [A-Za-z]+/g));
    expect([...used].sort()).toEqual([f.regular, f.strong].sort());
  });
});

describe('the halftone layer', () => {
  const sentinel = { color: (n: string) => `token(${n})`, num: t.num };
  const traced = mapStyleFor(ROOT, { ...opts, tokens: sentinel });
  const style = mapStyleFor(ROOT, opts);
  const meta = (style.metadata as Record<string, unknown>)[HALFTONE_KEY] as HalftoneMeta;
  const inks = [...new Set([...Object.values(meta.inks.form), ...Object.values(meta.inks.projectType), ...meta.species, meta.neutral])];

  it('is one circle layer, hidden until Halftone mode, over the roads and boundaries and under the labels and the drawn area', () => {
    const ids = style.layers.map((l) => l.id);
    const at = ids.indexOf(HALFTONE_LAYERS[0]);
    expect(style.layers[at]).toMatchObject({ type: 'circle', source: HALFTONE_SOURCE, layout: { visibility: 'none' } });
    for (const below of ['water', 'coast', 'roads-highway', 'roads-major', 'boundaries']) expect(ids.indexOf(below), below).toBeLessThan(at);
    for (const above of ['places-region', 'places-locality', BOX_LAYERS[0], BOX_LAYERS[1]]) expect(ids.indexOf(above), above).toBeGreaterThan(at);
    const bare = mapStyleFor(ROOT, { ...opts, publicDir: '/nonexistent' }).layers.map((l) => l.id);
    expect(bare.indexOf(HALFTONE_LAYERS[0])).toBeLessThan(bare.indexOf(BOX_LAYERS[0]));
  });

  it('takes every ink, the knockout stroke, and the radii from tokens', () => {
    const layer = JSON.stringify(traced.layers.find((l) => l.id === HALFTONE_LAYERS[0]));
    for (const ink of inks) expect(layer).toContain(`token(${ink})`);
    expect(layer).toContain('token(--map-halftone-stroke)');
    expect(meta.neutral).toBe('--map-halftone-neutral');
    expect(meta.radii).toEqual({ min: t.num('--map-halftone-radius-min'), max: t.num('--map-halftone-radius-max'), rosetteMax: t.num('--map-halftone-rosette-max'), stroke: t.num('--map-line-halftone') });
    // The metadata names tokens, never colors.
    expect(literalColors(meta)).toEqual([]);
  });

  it('inks forms and project types by their content.css accents, in vocabulary order', () => {
    expect(Object.entries(meta.inks.form)).toEqual(formTokens(ROOT).map((f) => [f.id, f.token]));
    expect(Object.keys(meta.inks.form)).toEqual(vocab.form.map((f) => f.id));
    expect(Object.keys(meta.inks.projectType)).toEqual(vocab.projectType.map((f) => f.id));
    expect(meta.inks.form).toMatchObject({ tree: '--p-green', shrub: '--p-teal', graminoid: '--p-ochre', bulb: '--p-vermillion' });
  });

  it('every halftone ink holds 3:1 against the land', () => {
    for (const ink of inks) expect(contrast(t.color(ink), t.color('--map-land')), ink).toBeGreaterThanOrEqual(3);
  });

  it('maps every ink the engine draws to its color, so no dot falls through to the neutral by accident', () => {
    const layer = style.layers.find((l) => l.id === HALFTONE_LAYERS[0]) as { paint: Record<string, unknown> };
    const match = layer.paint['circle-color'] as unknown[];
    const listed = new Set(match.slice(2, -1).filter((_, i) => i % 2 === 0));
    const { index } = buildData({ dataRoot: FIXTURES });
    const projects = index.records
      .filter((r) => r.type === 'project' && r.card.location)
      .map((r) => ({ key: r.key, lon: (r.card.location as number[])[0], lat: (r.card.location as number[])[1], projectType: String(r.card.projectType), plants: [] }));
    const out = binHalftone(projects, { zoom: 6, encode: 'projects', color: 'projectType', inks: meta.inks.projectType, neutral: meta.neutral });
    expect(out.features.features.length).toBeGreaterThan(0);
    for (const f of out.features.features) expect(listed.has(f.properties.ink) || f.properties.ink === meta.neutral, f.properties.ink).toBe(true);
  });
});

describe('glyphs', () => {
  const font = loadGlyphFont('Montserrat', '400');
  const ranges = glyphRanges('Montserrat Regular', font);

  it('cover Latin text in 256-codepoint ranges', () => {
    expect([...ranges.keys()]).toContain('0-255');
    expect([...ranges.keys()]).toContain('256-511');
    const basic = decodeRange(ranges.get('0-255')!);
    expect(basic.name).toBe('Montserrat Regular');
    expect(basic.range).toBe('0-255');
    for (let cp = 0x20; cp < 0x7f; cp++) expect(basic.glyphs.some((g) => g.id === cp), String.fromCharCode(cp)).toBe(true);
    expect(decodeRange(ranges.get('0-255')!).glyphs.find((g) => g.id === 0xf1), 'ñ').toBeDefined();
  });

  it('are signed distance fields in MapLibre’s layout', () => {
    const glyphs = decodeRange(ranges.get('0-255')!).glyphs;
    const A = glyphs.find((g) => g.id === 65)!;
    expect(A.bitmap.length).toBe((A.width + 2 * GLYPH_BUFFER) * (A.height + 2 * GLYPH_BUFFER));
    expect(A.height).toBeGreaterThanOrEqual(16);
    expect(A.height).toBeLessThanOrEqual(18);
    expect(A.top).toBeLessThan(0);
    // The buffer is outside the outline, and the outline has pixels past the edge value.
    const w = A.width + 2 * GLYPH_BUFFER;
    expect(Math.max(...A.bitmap.subarray(0, w))).toBeLessThan(192);
    expect(Math.max(...A.bitmap)).toBeGreaterThan(192);
    const space = glyphs.find((g) => g.id === 32)!;
    expect(space.bitmap.length).toBe(0);
    expect(space.advance).toBeGreaterThan(0);
  });

  it('encode the same bytes twice', () => {
    expect(Buffer.from(glyphRanges('Montserrat Regular', font).get('0-255')!).equals(Buffer.from(ranges.get('0-255')!))).toBe(true);
  });
});

describe('the basemap extract', () => {
  it('covers the three states', () => {
    const [w, s, e, n] = statesBbox(ROOT);
    for (const st of loadGeo(ROOT).states) {
      const [x0, y0, x1, y1] = st.bbox;
      expect(x0 > w && y0 > s && x1 < e && y1 < n, st.id).toBe(true);
    }
  });
});

describe('projects on the map', () => {
  it('every fixture project is a point with its type and status', () => {
    const { index } = buildData({ dataRoot: FIXTURES });
    const fc = projectFeatures(index.records);
    const projects = index.records.filter((r) => r.type === 'project');
    expect(fc.features).toHaveLength(projects.length);
    for (const f of fc.features) {
      expect(f.properties.projectType).not.toBe('');
      expect(['proposed', 'constructed']).toContain(f.properties.status);
      const [lon, lat] = f.geometry.coordinates;
      expect(deriveGeo({ lat, lon }, loadGeo(ROOT)).state).toBeDefined();
    }
  });

  /** `n` generated projects across WA, OR, and CA (metro clusters and statewide scatter), each inside a state. */
  function generated(n: number, seed: number): GeoJSON.Feature<GeoJSON.Point, Record<string, never>>[] {
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const centers = [[47.6, -122.33, 0.4], [45.52, -122.68, 0.4], [37.77, -122.42, 0.5], [34.05, -118.25, 0.6], [44.5, -120.5, 2.5], [38.5, -121.5, 2.5]] as const;
    const layers = loadGeo(ROOT);
    const points: GeoJSON.Feature<GeoJSON.Point, Record<string, never>>[] = [];
    while (points.length < n) {
      const [lat0, lon0, spread] = centers[points.length % centers.length];
      const lat = lat0 + (rand() - 0.5) * spread;
      const lon = lon0 + (rand() - 0.5) * spread;
      if (deriveGeo({ lat, lon }, layers).state) points.push({ type: 'Feature', geometry: { type: 'Point', coordinates: [lon, lat] }, properties: {} });
    }
    return points;
  }

  /** Every mark drawn at zooms 4–7 clears every other, strokes included, and every project is drawn once; returns the marks per zoom. */
  function clustersCleanly(points: GeoJSON.Feature<GeoJSON.Point, Record<string, never>>[]): Map<number, number> {
    // MapLibre runs supercluster with an 8192 extent and the radius scaled to it.
    const index = new Supercluster({ radius: CLUSTER.radius * 16, extent: 8192, maxZoom: CLUSTER.maxZoom }).load(points);
    const markRadius = t.num('--map-mark-radius') + t.num('--map-line-mark');
    const clusterRadius = (n: number) => (n >= CLUSTER.largeAt ? t.num('--map-cluster-radius-large') : t.num('--map-cluster-radius')) + t.num('--map-line-coast');
    const counts = new Map<number, number>();
    for (const z of [4, 5, 6, 7]) {
      const size = 512 * 2 ** z;
      const clusters = index.getClusters([-180, -85, 180, 85], z);
      expect(clusters.reduce((n, f) => n + ((f.properties as { point_count?: number }).point_count ?? 1), 0), `zoom ${z}: every project is drawn once`).toBe(points.length);
      const marks = clusters.map((f) => {
        const [lon, lat] = f.geometry.coordinates;
        const y = (0.5 - Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) / (2 * Math.PI)) * size;
        const n = (f.properties as { point_count?: number }).point_count;
        return { x: ((lon + 180) / 360) * size, y, r: n ? clusterRadius(n) : markRadius };
      });
      counts.set(z, marks.length);
      for (let i = 0; i < marks.length; i++)
        for (let j = i + 1; j < marks.length; j++) {
          const d = Math.hypot(marks[i].x - marks[j].x, marks[i].y - marks[j].y);
          expect(d, `zoom ${z}: marks ${i} and ${j}`).toBeGreaterThanOrEqual(marks[i].r + marks[j].r);
        }
    }
    return counts;
  }

  // The pilot's case: fifty projects at statewide zoom cluster without marks overlapping.
  it('fifty generated projects cluster without overlapping marks at statewide zooms', () => {
    const counts = clustersCleanly(generated(50, 7));
    for (const z of [4, 5]) expect(counts.get(z), `zoom ${z} clusters`).toBeLessThan(50);
  });

  // UX goal 5, as a fixed-set regression check (D79): 500 projects across WA, OR, and CA cluster with no overlapping marks at zooms 4–7.
  it('500 generated projects cluster without overlapping marks at zooms 4–7', () => {
    const counts = clustersCleanly(generated(500, 11));
    for (const z of [4, 5, 6, 7]) expect(counts.get(z), `zoom ${z} clusters`).toBeLessThan(500);
  });
});

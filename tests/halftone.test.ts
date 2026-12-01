import { describe, expect, it } from 'vitest';
import {
  binHalftone,
  CELL_GAP_PX,
  DEFAULT_RADII,
  DEFAULT_SPECIES_INKS,
  defaultColor,
  defaultEncode,
  hexAt,
  hexCenter,
  metersPerPixel,
  MONO,
  OTHER,
  PITCH_PX,
  pitchMeters,
  project,
  rosetteLayout,
  scaleRadius,
  TIER_MAX,
  TIER_STEP,
  tierZoom,
  unproject,
  type HalftoneOptions,
  type HalftoneProject,
  type HalftoneResult,
} from '../lib/halftone';

const FORM_INKS = {
  tree: '--p-green',
  shrub: '--p-teal',
  subshrub: '--p-olive',
  forb: '--p-magenta',
  graminoid: '--p-ochre',
  fern: '--p-blue',
  vine: '--p-purple',
  bulb: '--p-vermillion',
};
const TYPE_INKS = {
  park: '--p-green',
  campus: '--p-blue',
  streetscape: '--p-vermillion',
  commercial: '--p-purple',
  civic: '--p-magenta',
  stormwater: '--p-teal',
  restoration: '--p-olive',
  residential: '--p-ochre',
};
const FORMS = Object.keys(FORM_INKS);
const TYPES = Object.keys(TYPE_INKS);

/** Seeded PRNG (mulberry32) so generated portfolios are reproducible. */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** `n` projects across WA/OR/CA, clustered around a few metros, each with 1–8 plants. */
function portfolio(n: number, seed = 1): HalftoneProject[] {
  const r = rng(seed);
  const metros: [number, number][] = [
    [-122.33, 47.61],
    [-122.68, 45.52],
    [-122.42, 37.77],
    [-118.24, 34.05],
    [-117.16, 32.72],
    [-121.49, 38.58],
    [-117.43, 47.66],
    [-123.09, 44.05],
  ];
  return Array.from({ length: n }, (_, i) => {
    const [mx, my] = metros[Math.floor(r() * metros.length)];
    const spread = r() < 0.3 ? 2 : 0.3;
    return {
      key: `project/p${String(i).padStart(3, '0')}`,
      lon: mx + (r() - 0.5) * spread,
      lat: my + (r() - 0.5) * spread,
      projectType: TYPES[Math.floor(r() * TYPES.length)],
      plants: Array.from({ length: 1 + Math.floor(r() * 8) }, (_, j) => ({
        key: `plant/s${Math.floor(r() * 40)}-${j}`,
        quantity: Math.floor(r() * 200),
        form: FORMS[Math.floor(r() * FORMS.length)],
      })),
    };
  });
}

/** Every pair of dots, in px at the tier's own zoom, must not overlap (strokes included). */
function overlaps(res: HalftoneResult): string[] {
  const mpp = metersPerPixel(res.legend.tierZoom);
  const pts = res.features.features.map((f) => {
    const [x, y] = project(...f.geometry.coordinates);
    return { x: x / mpp, y: y / mpp, e: f.properties.radius + f.properties.stroke, cell: f.properties.cell };
  });
  const bad: string[] = [];
  for (let i = 0; i < pts.length; i++)
    for (let j = i + 1; j < pts.length; j++) {
      const a = pts[i];
      const b = pts[j];
      if (Math.hypot(a.x - b.x, a.y - b.y) < a.e + b.e - 1e-6) bad.push(`${a.cell} / ${b.cell}`);
    }
  return bad;
}

const at = (key: string, lon: number, lat: number, extra: Partial<HalftoneProject> = {}): HalftoneProject => ({ key, lon, lat, ...extra });
const opts = (o: Partial<HalftoneOptions> = {}): HalftoneOptions => ({ zoom: 7, encode: 'projects', color: 'projectType', inks: TYPE_INKS, ...o });

describe('zoom tiers and pitch', () => {
  it('snaps to half-zoom tiers within 0–10', () => {
    expect(tierZoom(5)).toBe(5);
    expect(tierZoom(5.49)).toBe(5);
    expect(tierZoom(5.5)).toBe(5.5);
    expect(tierZoom(5.99)).toBe(5.5);
    expect(tierZoom(-2)).toBe(0);
    expect(tierZoom(14)).toBe(10);
    expect(tierZoom(NaN)).toBe(0);
  });

  it('halves the geographic pitch per zoom level and keeps 22–31 px on screen', () => {
    for (let z = 3; z < 10; z += 0.25) {
      if (z + 1 < TIER_MAX + TIER_STEP) expect(pitchMeters(z + 1) / pitchMeters(z)).toBeCloseTo(0.5, 9);
      const onScreen = pitchMeters(z) / metersPerPixel(z);
      expect(onScreen).toBeGreaterThanOrEqual(PITCH_PX - 1e-9);
      expect(onScreen).toBeLessThan(PITCH_PX * Math.SQRT2);
    }
  });

  it('matches the spec’s ground spacing to within the tuning (≈40 km at z5, ≈1.25 km at z10, 42°N)', () => {
    const ground = (z: number) => (pitchMeters(z) * Math.cos((42 * Math.PI) / 180)) / 1000;
    expect(ground(5)).toBeGreaterThan(35);
    expect(ground(5)).toBeLessThan(50);
    expect(ground(10)).toBeGreaterThan(1);
    expect(ground(10)).toBeLessThan(1.5);
  });
});

describe('hex binning', () => {
  it('projects and unprojects Web Mercator', () => {
    const [lon, lat] = unproject(...project(-122.33, 47.61));
    expect(lon).toBeCloseTo(-122.33, 9);
    expect(lat).toBeCloseTo(47.61, 9);
  });

  it('bins every point to the nearest hex center (pointy-top axial)', () => {
    const pitch = 1000;
    const r = rng(7);
    for (let i = 0; i < 2000; i++) {
      const x = (r() - 0.5) * 20000;
      const y = (r() - 0.5) * 20000;
      const [q, rr] = hexAt(x, y, pitch);
      const [cx, cy] = hexCenter(q, rr, pitch);
      const d = Math.hypot(x - cx, y - cy);
      // Inside the hex: within the circumradius, and no neighbor center is closer.
      expect(d).toBeLessThanOrEqual(pitch / Math.sqrt(3) + 1e-9);
      for (const [dq, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, -1], [-1, 1]]) {
        const [nx, ny] = hexCenter(q + dq, rr + dr, pitch);
        expect(Math.hypot(x - nx, y - ny)).toBeGreaterThanOrEqual(d - 1e-9);
      }
    }
  });

  it('places neighbors one pitch apart', () => {
    const [ax, ay] = hexCenter(0, 0, 100);
    for (const [q, r] of [[1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1]]) {
      const [bx, by] = hexCenter(q, r, 100);
      expect(Math.hypot(bx - ax, by - ay)).toBeCloseTo(100, 9);
    }
  });

  it('derives centers from projected coordinates only: input order and zoom within a tier change nothing', () => {
    const ps = portfolio(80, 3);
    const a = binHalftone(ps, opts({ zoom: 7 }));
    const b = binHalftone([...ps].reverse(), opts({ zoom: 7.4 }));
    expect(b).toEqual(a);
    const c = binHalftone(ps, opts({ zoom: 7.5 }));
    expect(c.legend.tierZoom).toBe(7.5);
    expect(c.cells.length).toBeGreaterThanOrEqual(a.cells.length);
  });

  it('skips projects without a finite location', () => {
    const res = binHalftone([at('project/a', NaN, 45), at('project/b', -122.6, 45.5, { projectType: 'park' })], opts());
    expect(res.legend.projects).toBe(1);
    expect(res.cells.map((c) => c.projects)).toEqual([['project/b']]);
  });
});

describe('aggregation and size encoding', () => {
  const seattle = [
    at('project/a', -122.33, 47.61, { projectType: 'park', plants: [{ key: 'plant/x', quantity: 10, form: 'tree' }] }),
    at('project/b', -122.3301, 47.6101, { projectType: 'park', plants: [{ key: 'plant/x', quantity: 30, form: 'tree' }] }),
    at('project/c', -122.3302, 47.6102, { projectType: 'park', plants: [{ key: 'plant/y', quantity: 60, form: 'tree' }] }),
    at('project/d', -122.3303, 47.6103, { projectType: 'park', plants: [{ key: 'plant/y', quantity: 300, form: 'tree' }] }),
  ];
  const portland = at('project/e', -122.68, 45.52, { projectType: 'park', plants: [{ key: 'plant/x', quantity: 100, form: 'tree' }] });

  it('counts distinct projects per cell', () => {
    const res = binHalftone([...seattle, portland], opts());
    const values = res.cells.map((c) => c.value).sort();
    expect(values).toEqual([1, 4]);
    expect(res.legend.vmax).toBe(4);
  });

  it('sums matching quantities per cell', () => {
    const res = binHalftone([...seattle, portland], opts({ encode: 'quantity' }));
    expect(res.cells.map((c) => c.value).sort((a, b) => a - b)).toEqual([100, 400]);
  });

  it('scales area, not radius, linearly with the value', () => {
    const { min, max } = DEFAULT_RADII;
    expect(scaleRadius(0, 10, min, max)).toBe(min);
    expect(scaleRadius(10, 10, min, max)).toBe(max);
    expect(scaleRadius(20, 10, min, max)).toBe(max);
    // 4× the value doubles the radius span (4× the area above the floor).
    const span = (v: number) => scaleRadius(v, 16, 0, 8);
    expect(span(16) / span(4)).toBeCloseTo(2, 9);
    expect(span(16) ** 2 / span(4) ** 2).toBeCloseTo(4, 9);
  });

  it('sizes dots by the square-root scale, the largest cell at radius-max', () => {
    const res = binHalftone([...seattle, portland], opts());
    const r = Object.fromEntries(res.features.features.map((f) => [f.properties.value, f.properties.radius]));
    expect(r[1]).toBeCloseTo(DEFAULT_RADII.min + (DEFAULT_RADII.max - DEFAULT_RADII.min) * Math.sqrt(1 / 4), 9);
    expect(r[4]).toBe(DEFAULT_RADII.max);
  });

  it('caps quantity at the 98th percentile only for an extreme outlier, and says so', () => {
    const many = Array.from({ length: 100 }, (_, i) =>
      at(`project/q${i}`, -124 + (i % 10) * 0.6, 33 + Math.floor(i / 10) * 1.4, { projectType: 'park', plants: [{ key: 'plant/x', quantity: 10 + i, form: 'tree' }] }),
    );
    const plain = binHalftone(many, opts({ encode: 'quantity', zoom: 6 }));
    expect(plain.legend.capped).toBe(false);
    expect(plain.legend.vmax).toBe(109);

    many[0].plants![0].quantity = 50_000;
    const capped = binHalftone(many, opts({ encode: 'quantity', zoom: 6 }));
    expect(capped.legend.capped).toBe(true);
    expect(capped.legend.vmax).toBeLessThan(200);
    const outlier = capped.features.features.find((f) => f.properties.value === 50_000)!;
    expect(outlier.properties.radius).toBe(DEFAULT_RADII.max);
    // Project counts are never capped.
    expect(binHalftone(many, opts({ zoom: 6 })).legend.capped).toBe(false);
  });

  it('gives the legend integer min / mid / max samples with their radii', () => {
    const res = binHalftone([...seattle, portland], opts({ encode: 'quantity' }));
    expect(res.legend.samples.map((s) => s.value)).toEqual([100, 400]);
    const proj = binHalftone(portfolio(300, 5), opts({ zoom: 6 }));
    const s = proj.legend.samples;
    expect(s.length).toBe(3);
    expect(s[0].value).toBe(1);
    expect(s[2].value).toBe(proj.legend.vmax);
    expect(s[1].value).toBe(Math.round(proj.legend.vmax / 4));
    expect(s.every((x) => Number.isInteger(x.value))).toBe(true);
    expect(s[0].radius).toBeLessThan(s[1].radius);
    expect(s[1].radius).toBeLessThan(s[2].radius);
  });
});

describe('color assignment', () => {
  it('maps project type and form to the given accent tokens, and resolves them on request', () => {
    const ps = [at('project/a', -122.68, 45.52, { projectType: 'campus', plants: [{ key: 'plant/x', quantity: 5, form: 'graminoid' }] })];
    expect(binHalftone(ps, opts()).features.features[0].properties).toMatchObject({ category: 'campus', ink: '--p-blue', color: '--p-blue' });
    const f = binHalftone(ps, opts({ color: 'form', inks: FORM_INKS, resolveInk: (t) => `rgb(${t})` })).features.features[0].properties;
    expect(f).toMatchObject({ category: 'graminoid', ink: '--p-ochre', color: 'rgb(--p-ochre)' });
  });

  it('assigns up to six species hues in sorted key order and folds the rest into neutral', () => {
    const species = ['plant/g', 'plant/b', 'plant/a', 'plant/f', 'plant/c', 'plant/e', 'plant/d'];
    const ps = species.map((k, i) => at(`project/${i}`, -124 + i * 1.5, 40, { plants: [{ key: k, quantity: 1 }, { key: 'plant/zzz', quantity: 1 }] }));
    const res = binHalftone(ps, opts({ color: 'species', species, inks: undefined, zoom: 6 }));
    const cats = Object.fromEntries(res.legend.categories.map((c) => [c.id, c.ink]));
    expect(cats).toEqual({
      'plant/a': DEFAULT_SPECIES_INKS[0],
      'plant/b': DEFAULT_SPECIES_INKS[1],
      'plant/c': DEFAULT_SPECIES_INKS[2],
      'plant/d': DEFAULT_SPECIES_INKS[3],
      'plant/e': DEFAULT_SPECIES_INKS[4],
      'plant/f': DEFAULT_SPECIES_INKS[5],
      [OTHER]: '--map-halftone-neutral',
    });
    // The same selection in another order gives the same colors.
    const again = binHalftone(ps, opts({ color: 'species', species: [...species].reverse(), zoom: 6 }));
    expect(again.legend.categories).toEqual(res.legend.categories);
  });

  it('draws everything in neutral ink, one dot per cell, in mono', () => {
    const res = binHalftone(portfolio(200, 9), opts({ color: 'mono', zoom: 6 }));
    expect(new Set(res.features.features.map((f) => f.properties.ink))).toEqual(new Set(['--map-halftone-neutral']));
    expect(res.features.features.length).toBe(res.cells.length);
    expect(res.legend.categories.map((c) => c.id)).toEqual([MONO]);
  });

  it('sends unknown types, formless plants, and plantless projects to neutral', () => {
    const ps = [
      at('project/a', -122.68, 45.52, { projectType: 'mystery' }),
      at('project/b', -118.24, 34.05, { plants: [{ key: 'plant/x', quantity: 3 }] }),
    ];
    expect(binHalftone(ps, opts()).legend.categories.map((c) => c.id)).toEqual([OTHER]);
    expect(binHalftone(ps, opts({ color: 'form', inks: FORM_INKS })).legend.categories.map((c) => c.id)).toEqual([OTHER]);
  });

  it('picks the spec’s defaults', () => {
    expect(defaultEncode(false)).toBe('projects');
    expect(defaultEncode(true)).toBe('quantity');
    expect(defaultColor(false, 0)).toBe('projectType');
    expect(defaultColor(true, 1)).toBe('form');
    expect(defaultColor(true, 3)).toBe('species');
    expect(defaultColor(true, 7)).toBe('form');
  });
});

describe('dots and rosettes', () => {
  const cell = (forms: string[], qty: (i: number) => number = () => 10): HalftoneProject[] =>
    forms.map((form, i) => at(`project/${form}`, -122.68 + i * 1e-4, 45.52, { projectType: 'park', plants: [{ key: `plant/${form}`, quantity: qty(i), form }] }));

  it('draws one centered dot for a single category', () => {
    const res = binHalftone(cell(['tree', 'tree']), opts({ color: 'form', inks: FORM_INKS }));
    expect(res.features.features).toHaveLength(1);
    expect(res.features.features[0].geometry.coordinates).toEqual(res.cells[0].center);
    expect(res.features.features[0].properties.stroke).toBe(0);
  });

  it('draws 2–6 categories as a rosette of one stroked sub-dot each, never overlapping', () => {
    for (let n = 2; n <= 6; n++) {
      const res = binHalftone(cell(FORMS.slice(0, n), (i) => 10 * (i + 1)), opts({ color: 'form', inks: FORM_INKS, encode: 'quantity' }));
      expect(res.cells).toHaveLength(1);
      const dots = res.features.features;
      expect(dots).toHaveLength(n);
      expect(new Set(dots.map((d) => d.properties.ink)).size).toBe(n);
      expect(dots.every((d) => d.properties.stroke === DEFAULT_RADII.stroke)).toBe(true);
      expect(dots.every((d) => d.properties.radius <= DEFAULT_RADII.rosetteMax)).toBe(true);
      expect(overlaps(res), `n=${n}`).toEqual([]);
    }
  });

  it('fits every rosette inside its cell, leaving the cell gap, with slots no smaller than radius-min', () => {
    const fit = PITCH_PX / 2 - CELL_GAP_PX / 2;
    for (let n = 2; n <= 6; n++) {
      const l = rosetteLayout(n, fit, DEFAULT_RADII);
      expect(l.offsets).toHaveLength(n);
      expect(l.slot).toBeGreaterThanOrEqual(DEFAULT_RADII.min);
      expect(l.slot).toBeLessThanOrEqual(DEFAULT_RADII.rosetteMax);
      for (const [x, y] of l.offsets) expect(Math.hypot(x, y) + l.slot + DEFAULT_RADII.stroke).toBeLessThanOrEqual(fit + 1e-9);
    }
    expect(DEFAULT_RADII.max).toBeLessThanOrEqual(fit);
  });

  it('lays out pair, triangle, diamond, pentagon, and center+ring', () => {
    const fit = PITCH_PX / 2 - CELL_GAP_PX / 2;
    const deg = ([x, y]: [number, number]) => {
      const a = Math.round((Math.atan2(y, x) * 180) / Math.PI);
      return a === -180 ? 180 : a;
    };
    const angles = (n: number) => rosetteLayout(n, fit, DEFAULT_RADII).offsets.map(deg);
    expect(angles(2)).toEqual([180, 0]);
    expect(angles(3)).toEqual([90, -30, -150]);
    expect(angles(4)).toEqual([90, 0, -90, 180]);
    expect(angles(5)).toEqual([90, 18, -54, -126, 162]);
    const six = rosetteLayout(6, fit, DEFAULT_RADII).offsets;
    expect(six[0]).toEqual([0, 0]);
    expect(six.slice(1).map(deg)).toEqual([90, 18, -54, -126, 162]);
  });

  it('orders the ring by vocabulary and puts the largest of six at the center', () => {
    const forms = ['bulb', 'tree', 'fern', 'shrub', 'forb', 'vine'];
    const res = binHalftone(cell(forms, (i) => (forms[i] === 'fern' ? 500 : 10)), opts({ color: 'form', inks: FORM_INKS, encode: 'quantity' }));
    expect(res.cells[0].categories.map((c) => c.id)).toEqual(['fern', 'tree', 'shrub', 'forb', 'vine', 'bulb']);
    const three = binHalftone(cell(['vine', 'tree', 'forb'], (i) => 10 * (3 - i)), opts({ color: 'form', inks: FORM_INKS }));
    expect(three.cells[0].categories.map((c) => c.id)).toEqual(['tree', 'forb', 'vine']);
  });

  it('folds a seventh and eighth category with the smallest into one neutral dot', () => {
    const res = binHalftone(cell(FORMS, (i) => 100 - i), opts({ color: 'form', inks: FORM_INKS, encode: 'quantity' }));
    const cats = res.cells[0].categories;
    expect(cats).toHaveLength(6);
    const other = cats.find((c) => c.id === OTHER)!;
    expect(other.ink).toBe('--map-halftone-neutral');
    expect(other.quantity).toBe(100 - 5 + 100 - 6 + 100 - 7);
    expect(other.projects).toBe(3);
    expect(overlaps(res)).toEqual([]);
  });

  it('sizes sub-dots by their category value on the cell scale', () => {
    const res = binHalftone(cell(['tree', 'shrub'], (i) => (i === 0 ? 400 : 25)), opts({ color: 'form', inks: FORM_INKS, encode: 'quantity' }));
    const [tree, shrub] = res.features.features;
    expect(tree.properties.category).toBe('tree');
    expect(tree.properties.radius).toBeGreaterThan(shrub.properties.radius);
  });

  it('reports a cell’s projects and per-category breakdown for hover and drill-down', () => {
    const res = binHalftone(cell(['tree', 'shrub', 'tree']), opts({ color: 'form', inks: FORM_INKS, encode: 'quantity' }));
    expect(res.cells[0]).toMatchObject({ value: 30, quantity: 30, projects: ['project/shrub', 'project/tree'] });
  });
});

describe('500 projects', () => {
  const ps = portfolio(500, 42);

  it('bins and builds GeoJSON in < 50 ms', () => {
    const run = () => binHalftone(ps, { zoom: 6, encode: 'quantity', color: 'form', inks: FORM_INKS });
    run(); // warm up
    const times: number[] = [];
    for (let i = 0; i < 5; i++) {
      const t = performance.now();
      run();
      times.push(performance.now() - t);
    }
    expect(Math.min(...times)).toBeLessThan(50);
  });

  it('draws no overlapping dots at any tier from statewide to metro', () => {
    for (const zoom of [4, 5, 6, 7, 8, 9, 10]) {
      for (const color of ['form', 'projectType'] as const) {
        const res = binHalftone(ps, { zoom, encode: 'quantity', color, inks: color === 'form' ? FORM_INKS : TYPE_INKS });
        expect(res.legend.projects).toBe(500);
        expect(res.cells.reduce((n, c) => n + c.projects.length, 0)).toBe(500);
        expect(overlaps(res), `zoom ${zoom} ${color}`).toEqual([]);
      }
    }
  });
});

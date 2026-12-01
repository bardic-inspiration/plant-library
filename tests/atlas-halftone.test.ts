// A3 Halftone layer (#105): the Atlas's display mode in the URL, what the halftone engine reads from a query, and the spec's cases.
import { describe, expect, it } from 'vitest';
import site from '../config/site.json' with { type: 'json' };
import { parseAtlasQuery, queryAtlas, serializeAtlasQuery } from '../lib/atlas-query';
import { buildData } from '../lib/build-data';
import { binHalftone, halftoneView, withHalftoneView } from '../lib/halftone';
import { atlasHalftoneProjects } from '../lib/map-data';
import { HALFTONE_KEY, type HalftoneMeta } from '../lib/map-style';
import { mapStyleFor } from '../lib/map-style-load';
import { FIXTURES, ROOT } from './helpers';

const index = buildData({ dataRoot: FIXTURES }).index;
const meta = mapStyleFor(ROOT, { base: site.base, basemap: site.basemap.file }).metadata as Record<string, unknown>;
const halftone = meta[HALFTONE_KEY] as HalftoneMeta;

/** Bin a URL's query as the Atlas does. */
function bin(search: string, zoom = 5) {
  const q = parseAtlasQuery(search);
  const result = queryAtlas(index, q);
  const view = halftoneView(q.extra, result.plantFilterActive, q.species.length);
  const out = binHalftone(atlasHalftoneProjects(result), {
    zoom,
    encode: view.encode,
    color: view.color,
    inks: view.color === 'form' ? halftone.inks.form : view.color === 'projectType' ? halftone.inks.projectType : undefined,
    species: q.species,
    speciesInks: halftone.species,
    neutral: halftone.neutral,
    radii: halftone.radii,
  });
  return { q, result, view, out };
}

describe('the map display in the URL (map, encode, color)', () => {
  it('opens on Pins, with the halftone defaults for the query', () => {
    expect(halftoneView({}, false, 0)).toEqual({ mode: 'pins', encode: 'projects', color: 'projectType' });
    expect(halftoneView({}, true, 0)).toEqual({ mode: 'pins', encode: 'quantity', color: 'form' });
    expect(halftoneView({}, true, 3)).toEqual({ mode: 'pins', encode: 'quantity', color: 'species' });
    expect(halftoneView({}, true, 7)).toMatchObject({ color: 'form' });
  });

  it('reads the parameters, falling back to the defaults for unknown values and for species with none selected', () => {
    expect(halftoneView({ map: 'halftone', encode: 'quantity', color: 'mono' }, false, 0)).toEqual({ mode: 'halftone', encode: 'quantity', color: 'mono' });
    expect(halftoneView({ map: 'heat', encode: 'area', color: 'bloom' }, false, 0)).toEqual({ mode: 'pins', encode: 'projects', color: 'projectType' });
    expect(halftoneView({ color: 'species' }, true, 0).color).toBe('form');
    expect(halftoneView({ color: 'species' }, true, 1).color).toBe('species');
  });

  it('writes only what differs from the defaults, keeping other parameters', () => {
    const extra = { center: '-122,47', zoom: '6' };
    const on = withHalftoneView(extra, { mode: 'halftone' }, false, 0);
    expect(on).toEqual({ ...extra, map: 'halftone' });
    expect(withHalftoneView(on, { encode: 'quantity' }, false, 0)).toEqual({ ...extra, map: 'halftone', encode: 'quantity' });
    expect(withHalftoneView({ ...on, encode: 'quantity' }, { encode: 'projects' }, false, 0)).toEqual(on);
    expect(withHalftoneView(on, { color: 'form' }, true, 0)).toEqual({ ...extra, map: 'halftone' });
    expect(withHalftoneView(on, { mode: 'pins' }, false, 0)).toEqual(extra);
  });

  it('round-trips through the Atlas URL', () => {
    const q = parseAtlasQuery('?plant.form=graminoid&map=halftone&encode=projects&color=mono');
    expect(serializeAtlasQuery(q)).toBe('?plant.form=graminoid&color=mono&encode=projects&map=halftone');
    const again = parseAtlasQuery(serializeAtlasQuery(q));
    expect(halftoneView(again.extra, true, 0)).toEqual({ mode: 'halftone', encode: 'projects', color: 'mono' });
  });
});

describe('what the halftone reads from a query', () => {
  it('every located project in the Projects panel, with its type and every plant it lists when no plant filter is active', () => {
    const result = queryAtlas(index, parseAtlasQuery(''));
    const projects = atlasHalftoneProjects(result);
    expect(projects.map((p) => p.key).sort()).toEqual(result.projects.filter((r) => r.record.card.location).map((r) => r.record.key).sort());
    for (const p of projects) {
      const rec = index.records.find((r) => r.key === p.key)!;
      expect(p.projectType).toBe(rec.card.projectType);
      expect(p.plants!.map((x) => x.key).sort()).toEqual(Object.keys((rec.card.quantities as Record<string, number>) ?? {}).sort());
    }
  });

  it('under a plant filter, only the matching plants, whose quantities are the row’s matched quantity, each with its form', () => {
    const result = queryAtlas(index, parseAtlasQuery('plant.form=graminoid'));
    for (const p of atlasHalftoneProjects(result)) {
      const row = result.projects.find((r) => r.record.key === p.key)!;
      expect(p.plants!.length).toBe(row.matchedSpecies);
      expect(p.plants!.reduce((s, x) => s + x.quantity, 0)).toBe(row.matchedQuantity);
      for (const x of p.plants!) expect(x.form).toBe('graminoid');
    }
  });
});

describe('the spec’s cases', () => {
  it('opening state in Halftone: every located project, colored by project type ink', () => {
    const { result, view, out } = bin('?map=halftone');
    expect(view).toEqual({ mode: 'halftone', encode: 'projects', color: 'projectType' });
    expect(out.legend.projects).toBe(result.projects.filter((r) => r.record.card.location).length);
    const typeInks = new Set(Object.values(halftone.inks.projectType));
    for (const f of out.features.features) expect(typeInks.has(f.properties.ink), f.properties.ink).toBe(true);
  });

  // The spec's case is grasses; the fixture library has no grasses on a WA project, so shrubs stand in.
  it('one form in Washington under Quantity: dots in WA only, in that form’s ink, sized by its quantity', () => {
    const { result, view, out } = bin('?plant.form=shrub&geo.state=WA&map=halftone&encode=quantity');
    expect(view).toMatchObject({ encode: 'quantity', color: 'form' });
    expect(out.features.features.length).toBeGreaterThan(0);
    for (const f of out.features.features) expect(f.properties.ink).toBe(halftone.inks.form.shrub);
    const total = out.cells.reduce((s, c) => s + c.value, 0);
    expect(total).toBe(result.projects.reduce((s, r) => s + r.matchedQuantity, 0));
    for (const c of out.cells) expect(c.center[1]).toBeGreaterThan(45.4);
  });

  it('several species under Selected species: one ink per species, a single dot where a cell holds one, a rosette where it holds more', () => {
    const species = [...new Set(queryAtlas(index, parseAtlasQuery('')).species.slice(0, 3).map((s) => s.record.key))];
    const { out } = bin(`?${species.map((s) => `species=${s}`).join('&')}&map=halftone`, 10);
    const inks = new Map(out.features.features.map((f) => [f.properties.category, f.properties.ink]));
    for (const s of species) if (inks.has(s)) expect(inks.get(s)).toBe(halftone.species[[...species].sort().indexOf(s)]);
    for (const c of out.cells) {
      const dots = out.features.features.filter((f) => f.properties.cell === c.id);
      expect(dots.length).toBe(c.categories.length);
      if (dots.length === 1) expect(dots[0].properties.stroke).toBe(0);
      else for (const d of dots) expect(d.properties.stroke).toBe(halftone.radii.stroke);
    }
  });
});

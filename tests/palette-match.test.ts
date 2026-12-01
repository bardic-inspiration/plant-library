import { describe, expect, it } from 'vitest';
import { buildData } from '../lib/build-data';
import { atlasFacetCounts, effectiveProjectSort, emptyAtlasQuery, parseAtlasQuery, queryAtlas, serializeAtlasQuery } from '../lib/atlas-query';
import {
  DEFAULT_PALETTE_MIN,
  comparePaletteMatch,
  inPalette,
  matchProject,
  missingFromProject,
  paletteSettings,
  resolveReferencePalette,
  speciesGroupKey,
  type PaletteSettings,
} from '../lib/palette-match';
import type { IndexRecord, LibraryIndex } from '../lib/types';
import { FIXTURES } from './helpers';

/** A5 pilot: percent-of-palette matching (docs/site.md#reference-palettes, #111). */

type Parts = [string, 'i' | 'r' | 't'][];

function rec(type: string, id: string, extra: Partial<IndexRecord> = {}): IndexRecord {
  return {
    key: `${type}/${id}`,
    type,
    id,
    name: id,
    summary: '',
    url: `/${type}/${id}/`,
    facets: {},
    tags: {},
    refs: [],
    refBy: [],
    sort: { name: id },
    search: {},
    card: {},
    createdAt: '2026-01-01',
    ...extra,
  };
}

const plant = (id: string, parts: Parts) => rec('plant', id, { nameParts: parts });
/** A list-bearing record: `quantities` by ref (sizes already summed, as the index stores them), `unsourced` distinct plain-text names. */
const listed = (type: 'project' | 'palette', id: string, quantities: Record<string, number>, unsourced = 0, facets: Record<string, string[]> = {}) =>
  rec(type, id, { card: { quantities, plantCount: Object.keys(quantities).length + unsourced }, facets });

const plants = [
  plant('acer-circinatum', [['Acer', 'i'], ['circinatum', 'i']]),
  plant('acer-circinatum-pacific-fire', [['Acer', 'i'], ['circinatum', 'i'], ['‘Pacific Fire’', 'r']]),
  plant('carex-obnupta', [['Carex', 'i'], ['obnupta', 'i']]),
  plant('gaultheria-shallon', [['Gaultheria', 'i'], ['shallon', 'i']]),
  plant('polystichum-munitum', [['Polystichum', 'i'], ['munitum', 'i']]),
  plant('pinus-contorta', [['Pinus', 'i'], ['contorta', 'i']]),
  plant('pinus-contorta-var-contorta', [['Pinus', 'i'], ['contorta', 'i'], ['var.', 'r'], ['contorta', 'i']]),
  plant('rosa-radrazz', [['Rosa', 'i'], ['‘Radrazz’', 'r'], ['Knock Out', 't']]),
  plant('rosa-sunny', [['Rosa', 'i'], ['‘Sunny’', 'r']]),
  plant('salix-x-sepulcralis', [['Salix', 'i'], ['×', 'r'], ['sepulcralis', 'i']]),
  plant('thuja-plicata', [['Thuja', 'i'], ['plicata', 'i']]),
];
const plantByKey = new Map(plants.map((p) => [p.key, p]));

const settings = (over: Partial<PaletteSettings> = {}): PaletteSettings => ({ ref: 'palette/std', min: 75, mode: 'contains', cultivars: false, ...over });

function resolve(palette: IndexRecord, over: Partial<PaletteSettings> = {}, species: string[] = []) {
  const s = settings({ ref: palette.key, ...over });
  return resolveReferencePalette(s, new Map([[palette.key, palette]]), plantByKey, species);
}

// A standard of four species plus one unsourced name.
const standard = listed(
  'palette',
  'std',
  { 'plant/acer-circinatum': 0, 'plant/carex-obnupta': 0, 'plant/gaultheria-shallon': 0, 'plant/polystichum-munitum': 0 },
  1,
);

describe('palette URL settings', () => {
  it('round-trips every palette parameter and canonicalizes defaults', () => {
    const raw = '?palette=project/bothell-main-street&paletteMin=50&paletteMode=from-qty&paletteCultivars=1';
    const q = parseAtlasQuery(raw);
    expect(paletteSettings(q.extra)).toEqual({ ref: 'project/bothell-main-street', min: 50, mode: 'from-qty', cultivars: true });
    expect(parseAtlasQuery(serializeAtlasQuery(q))).toEqual(q);
    expect(serializeAtlasQuery(q)).toBe(`?${new URLSearchParams(raw.slice(1)).toString().split('&').sort().join('&')}`);
  });

  it('fills the default threshold, omits the default mode, and keeps cultivars only as 1', () => {
    const q = parseAtlasQuery('?palette=palette/rain-garden&paletteMode=contains&paletteCultivars=yes');
    expect(q.extra).toEqual({ palette: 'palette/rain-garden', paletteMin: String(DEFAULT_PALETTE_MIN) });
    expect(serializeAtlasQuery(q)).toBe('?palette=palette%2Frain-garden&paletteMin=75');
  });

  it('clamps the threshold to 1–100 and falls back on a non-number', () => {
    expect(parseAtlasQuery('?palette=custom&paletteMin=0').extra.paletteMin).toBe('1');
    expect(parseAtlasQuery('?palette=custom&paletteMin=250').extra.paletteMin).toBe('100');
    expect(parseAtlasQuery('?palette=custom&paletteMin=66.6').extra.paletteMin).toBe('67');
    expect(parseAtlasQuery('?palette=custom&paletteMin=lots').extra.paletteMin).toBe('75');
  });

  it('drops the whole filter when palette is missing or malformed', () => {
    expect(parseAtlasQuery('?paletteMin=50&paletteMode=from&paletteCultivars=1').extra).toEqual({});
    expect(parseAtlasQuery('?palette=plant/acer-circinatum&paletteMin=50').extra).toEqual({});
    expect(paletteSettings({})).toBeNull();
  });

  it('sorts by palette match while a palette is active unless another sort was chosen', () => {
    expect(effectiveProjectSort(parseAtlasQuery('?palette=palette/std'))).toBe('paletteMatch');
    expect(effectiveProjectSort(parseAtlasQuery('?palette=palette/std&sortProjects=size'))).toBe('size');
    expect(effectiveProjectSort(emptyAtlasQuery())).toBe('name');
  });
});

describe('species group keys', () => {
  it('matches exactly with cultivars off', () => {
    expect(speciesGroupKey('plant/acer-circinatum-pacific-fire', plantByKey.get('plant/acer-circinatum-pacific-fire'), false)).toBe(
      'plant/acer-circinatum-pacific-fire',
    );
  });

  it('rolls cultivars and varieties up to genus + species with cultivars on', () => {
    const g = (k: string) => speciesGroupKey(k, plantByKey.get(k), true);
    expect(g('plant/acer-circinatum-pacific-fire')).toBe(g('plant/acer-circinatum'));
    expect(g('plant/pinus-contorta-var-contorta')).toBe(g('plant/pinus-contorta'));
    expect(g('plant/acer-circinatum')).toBe('taxon:acer circinatum');
    // A named hybrid with an epithet rolls up too; one with no epithet keeps its exact ref.
    expect(g('plant/salix-x-sepulcralis')).toBe('taxon:salix sepulcralis');
    expect(g('plant/rosa-radrazz')).toBe('plant/rosa-radrazz');
    expect(g('plant/rosa-sunny')).not.toBe(g('plant/rosa-radrazz'));
    // A ref the library lacks keeps its ref.
    expect(g('plant/unknown')).toBe('plant/unknown');
  });
});

describe('matching modes', () => {
  // Three of the four palette species, plus thuja (not in the palette) and one unsourced name.
  const project = listed(
    'project',
    'p',
    { 'plant/acer-circinatum': 10, 'plant/carex-obnupta': 30, 'plant/gaultheria-shallon': 50, 'plant/thuja-plicata': 10 },
    1,
  );

  it('contains: shared over palette species', () => {
    const m = matchProject(project, resolve(standard), plantByKey);
    expect(m).toMatchObject({ shared: 3, numerator: 3, denominator: 4, percent: 75, meets: true, skipped: 1 });
  });

  it('from: shared over project species', () => {
    const m = matchProject(project, resolve(standard, { mode: 'from' }), plantByKey);
    expect(m).toMatchObject({ shared: 3, numerator: 3, denominator: 4, percent: 75, meets: true });
  });

  it('from-qty: shared plants over project plants', () => {
    const m = matchProject(project, resolve(standard, { mode: 'from-qty', min: 91 }), plantByKey);
    expect(m).toMatchObject({ shared: 3, numerator: 90, denominator: 100, percent: 90, meets: false });
  });

  it('thresholds compare exactly, never by a rounded figure', () => {
    // 2/3 is 66.67%: it meets 66 and misses 67.
    const two = listed('project', 'two', { 'plant/acer-circinatum': 1, 'plant/carex-obnupta': 1, 'plant/thuja-plicata': 1 });
    expect(matchProject(two, resolve(standard, { mode: 'from', min: 66 }), plantByKey).meets).toBe(true);
    expect(matchProject(two, resolve(standard, { mode: 'from', min: 67 }), plantByKey).meets).toBe(false);
    // 100% means every one.
    const all = listed('project', 'all', { 'plant/acer-circinatum': 1, 'plant/carex-obnupta': 1, 'plant/gaultheria-shallon': 1, 'plant/polystichum-munitum': 1 });
    expect(matchProject(all, resolve(standard, { min: 100 }), plantByKey).meets).toBe(true);
    expect(matchProject(project, resolve(standard, { min: 100 }), plantByKey).meets).toBe(false);
  });

  it('a species at several sizes counts once and its quantities sum (as the index stores them)', () => {
    const r = resolve(standard, { mode: 'from-qty' });
    // `quantities` already sums sizes per ref (build-data `plantQuantities`): #2 × 4 and #5 × 6 → 10.
    const sized = listed('project', 'sized', { 'plant/acer-circinatum': 10, 'plant/thuja-plicata': 10 });
    expect(matchProject(sized, r, plantByKey)).toMatchObject({ shared: 1, numerator: 10, denominator: 20, percent: 50 });
  });

  it('from-qty with no quantities on the project has no percentage', () => {
    const bare = listed('project', 'bare', { 'plant/acer-circinatum': 0 });
    expect(matchProject(bare, resolve(standard, { mode: 'from-qty', min: 1 }), plantByKey)).toMatchObject({ percent: null, meets: false });
  });

  it('a project with only unsourced names has no percentage in from mode', () => {
    const textOnly = listed('project', 'text', {}, 3);
    expect(matchProject(textOnly, resolve(standard, { mode: 'from', min: 1 }), plantByKey)).toMatchObject({
      percent: null,
      meets: false,
      skipped: 3,
    });
  });
});

describe('Include cultivars & varieties', () => {
  const cultivarProject = listed('project', 'cv', { 'plant/acer-circinatum-pacific-fire': 5, 'plant/pinus-contorta-var-contorta': 5 });

  it('off: a cultivar does not match its species', () => {
    const m = matchProject(cultivarProject, resolve(standard, { min: 25 }), plantByKey);
    expect(m).toMatchObject({ shared: 0, meets: false });
  });

  it('on: a cultivar on a project matches its species on the palette, and vice versa', () => {
    expect(matchProject(cultivarProject, resolve(standard, { min: 25, cultivars: true }), plantByKey)).toMatchObject({
      shared: 1,
      percent: 25,
      meets: true,
    });
    const cvPalette = listed('palette', 'cvp', { 'plant/acer-circinatum-pacific-fire': 0 });
    const speciesProject = listed('project', 'sp', { 'plant/acer-circinatum': 3 });
    expect(matchProject(speciesProject, resolve(cvPalette, { cultivars: true }), plantByKey).percent).toBe(100);
    expect(inPalette('plant/acer-circinatum', resolve(cvPalette, { cultivars: true }), plantByKey)).toBe(true);
    expect(inPalette('plant/acer-circinatum', resolve(cvPalette), plantByKey)).toBe(false);
  });

  it('on: a species and its cultivar on one list count as one species, quantities summed', () => {
    const both = listed('project', 'both', { 'plant/acer-circinatum': 4, 'plant/acer-circinatum-pacific-fire': 6, 'plant/thuja-plicata': 10 });
    expect(matchProject(both, resolve(standard, { mode: 'from', cultivars: true }), plantByKey)).toMatchObject({ shared: 1, denominator: 2, percent: 50 });
    expect(matchProject(both, resolve(standard, { mode: 'from-qty', cultivars: true }), plantByKey)).toMatchObject({ numerator: 10, denominator: 20 });
  });

  it('on: a hybrid without an epithet still matches only by exact ref', () => {
    const rosePalette = listed('palette', 'rose', { 'plant/rosa-radrazz': 0 });
    const otherRose = listed('project', 'rose', { 'plant/rosa-sunny': 1 });
    expect(matchProject(otherRose, resolve(rosePalette, { cultivars: true, min: 1 }), plantByKey).meets).toBe(false);
  });
});

describe('reference palette resolution', () => {
  it('skips unsourced names and refs the library lacks, and reports them', () => {
    const r = resolve(listed('palette', 'gaps', { 'plant/acer-circinatum': 0, 'plant/not-in-library': 0 }, 2));
    expect(r.species).toEqual(['plant/acer-circinatum']);
    expect(r.skipped).toBe(3);
    expect(r.empty).toBe(false);
  });

  it('an empty palette matches nothing without dividing by zero', () => {
    const r = resolve(listed('palette', 'empty', {}, 2));
    expect(r).toMatchObject({ empty: true, skipped: 2, found: true });
    const m = matchProject(listed('project', 'p', { 'plant/acer-circinatum': 1 }), r, plantByKey);
    expect(m).toMatchObject({ percent: null, meets: false, denominator: 0 });
  });

  it('an unknown ref resolves as an empty palette marked not found', () => {
    const r = resolveReferencePalette(settings({ ref: 'palette/gone' }), new Map(), plantByKey, []);
    expect(r).toMatchObject({ found: false, empty: true, kind: 'palette' });
    // A ref of the wrong type is not found either.
    const proj = listed('project', 'std', {});
    expect(resolveReferencePalette(settings({ ref: 'palette/std' }), new Map([['palette/std', proj]]), plantByKey, []).found).toBe(false);
  });

  it('custom takes the species selection, deduplicated', () => {
    const r = resolveReferencePalette(
      settings({ ref: 'custom' }),
      new Map(),
      plantByKey,
      ['plant/thuja-plicata', 'plant/acer-circinatum', 'plant/thuja-plicata', 'plant/nope'],
    );
    expect(r).toMatchObject({ kind: 'custom', found: true, species: ['plant/acer-circinatum', 'plant/thuja-plicata'], skipped: 1 });
  });

  it('lists palette species missing from a project', () => {
    const project = listed('project', 'p', { 'plant/acer-circinatum-pacific-fire': 1, 'plant/carex-obnupta': 1 });
    expect(missingFromProject(project, resolve(standard), plantByKey)).toEqual([
      'plant/acer-circinatum',
      'plant/gaultheria-shallon',
      'plant/polystichum-munitum',
    ]);
    expect(missingFromProject(project, resolve(standard, { cultivars: true }), plantByKey)).toEqual([
      'plant/gaultheria-shallon',
      'plant/polystichum-munitum',
    ]);
  });
});

describe('palette match order', () => {
  const m = (percent: number | null, shared: number) => ({ shared, numerator: 0, denominator: 0, percent, meets: true, skipped: 0 });
  it('sorts percentage desc, then shared species desc, then name asc, no percentage last', () => {
    const rows = [
      { name: 'b', match: m(50, 2) },
      { name: 'a', match: m(50, 2) },
      { name: 'c', match: m(50, 5) },
      { name: 'd', match: m(90, 1) },
      { name: 'e', match: m(null, 9) },
    ];
    expect([...rows].sort(comparePaletteMatch).map((r) => r.name)).toEqual(['d', 'c', 'a', 'b', 'e']);
  });
});

describe('queryAtlas with a reference palette (fixture library)', () => {
  const index: LibraryIndex = buildData({ dataRoot: FIXTURES }).index;
  const keys = (res: ReturnType<typeof queryAtlas>) => res.projects.map((p) => p.record.key);

  it('keeps palettes out of the results and filters projects by the threshold, best match first', () => {
    // bioswale-bottom: carex, camassia, thuja, arctostaphylos.
    const res = queryAtlas(index, parseAtlasQuery('?palette=palette/bioswale-bottom&paletteMin=25'));
    expect(res.projects.every((p) => p.record.type === 'project')).toBe(true);
    expect(keys(res)).toEqual([
      'project/bothell-main-street',
      'project/mirada-terraces',
      'project/pine-street-trees',
      'project/ridge-meadow-swale',
      'project/stateline-orchard-campus',
      'project/umatilla-bank-restoration',
    ]);
    expect(res.projects.every((p) => p.palette?.percent === 25 && p.palette.denominator === 4)).toBe(true);
    expect(res.palette?.reference.species).toHaveLength(4);
    expect(res.palette?.anchor).toBeUndefined();
  });

  it('from mode ranks by share of each project from the palette', () => {
    const res = queryAtlas(index, parseAtlasQuery('?palette=palette/bioswale-bottom&paletteMin=50&paletteMode=from'));
    // ridge-meadow-swale lists only carex (1/1); mirada 1/2; umatilla 1/2.
    expect(keys(res)).toEqual(['project/ridge-meadow-swale', 'project/mirada-terraces', 'project/umatilla-bank-restoration']);
    expect(res.projects[0].palette).toMatchObject({ percent: 100, numerator: 1, denominator: 1, skipped: 2 });
  });

  it('from-qty mode weighs by quantity', () => {
    const res = queryAtlas(index, parseAtlasQuery('?palette=palette/bioswale-bottom&paletteMin=60&paletteMode=from-qty'));
    // umatilla: camassia 800 of 1,200 (66.7%); mirada: arctostaphylos 150 of 156; ridge: 200 of 200.
    expect(keys(res)).toEqual(['project/ridge-meadow-swale', 'project/mirada-terraces', 'project/umatilla-bank-restoration']);
    expect(res.projects[2].palette).toMatchObject({ numerator: 800, denominator: 1200 });
  });

  it('pins a reference project as the anchor, never among the matches, whatever the other filters', () => {
    const res = queryAtlas(index, parseAtlasQuery('?palette=project/bothell-main-street&paletteMin=50&geo.state=CA'));
    expect(res.palette?.anchor?.record.key).toBe('project/bothell-main-street');
    expect(res.palette?.anchor?.palette?.percent).toBe(100);
    expect(keys(res)).not.toContain('project/bothell-main-street');
    // bothell: thuja, gaultheria, polystichum, garrya. No CA project shares half of it.
    expect(keys(res)).toEqual([]);

    const wa = queryAtlas(index, parseAtlasQuery('?palette=project/bothell-main-street&paletteMin=50'));
    expect(keys(wa)).toEqual(['project/bellevue-grove-park', 'project/pine-street-trees']);
  });

  it('marks palette species in the Species panel, which still lists their companions', () => {
    const res = queryAtlas(index, parseAtlasQuery('?palette=project/bothell-main-street&paletteMin=50'));
    const flags = Object.fromEntries(res.species.map((s) => [s.record.key, s.inPalette]));
    expect(flags['plant/polystichum-munitum']).toBe(true);
    expect(flags['plant/acer-circinatum']).toBe(false);
    // The anchor's own species are counted only from matching projects.
    expect(flags['plant/garrya-elliptica']).toBeUndefined();
  });

  it('combines with spatial filters and scopes facet counts to the matches', () => {
    const q = parseAtlasQuery('?geo.state=OR&palette=palette/bioswale-bottom&paletteMin=25');
    expect(keys(queryAtlas(index, q))).toEqual(['project/umatilla-bank-restoration']);
    const counts = atlasFacetCounts(index, q);
    expect(counts['geo.state']).toMatchObject({ WA: 3, OR: 1, CA: 2 });
  });

  it('includes cultivars on request', () => {
    // Rosa 'Radrazz' (no epithet) on sunny-street-standard stays an exact ref; umatilla shares achillea (1 of 2).
    const exact = queryAtlas(index, parseAtlasQuery('?palette=palette/sunny-street-standard&paletteMin=50&paletteMode=from&paletteCultivars=1'));
    expect(keys(exact)).toEqual(['project/umatilla-bank-restoration']);
    // Bellevue Grove Park plants Acer circinatum; a palette of 'Pacific Fire' finds it only with cultivars included.
    const cv = queryAtlas(index, parseAtlasQuery('?palette=custom&species=plant/acer-circinatum-pacific-fire&paletteMin=100'));
    expect(keys(cv)).toEqual([]);
    const cvOn = queryAtlas(index, parseAtlasQuery('?palette=custom&species=plant/acer-circinatum-pacific-fire&paletteMin=100&paletteCultivars=1'));
    expect(keys(cvOn)).toEqual(['project/bellevue-grove-park']);
  });

  it('custom consumes the species selection as the palette rather than as a plant filter', () => {
    const res = queryAtlas(index, parseAtlasQuery('?palette=custom&species=plant/thuja-plicata&species=plant/polystichum-munitum&paletteMin=100'));
    expect(keys(res)).toEqual(['project/bothell-main-street', 'project/pine-street-trees']);
    expect(res.plantFilterActive).toBe(false);
    // Every species on those projects is listed, the palette's two badged.
    expect(res.species.filter((s) => s.inPalette).map((s) => s.record.key).sort()).toEqual(['plant/polystichum-munitum', 'plant/thuja-plicata']);
    expect(res.species.length).toBeGreaterThan(2);
  });

  it('an empty or unknown palette lists no projects', () => {
    const res = queryAtlas(index, parseAtlasQuery('?palette=palette/does-not-exist'));
    expect(res.projects).toEqual([]);
    expect(res.palette?.reference).toMatchObject({ found: false, empty: true });
    expect(queryAtlas(index, parseAtlasQuery('?palette=custom')).projects).toEqual([]);
  });

  it('an explicit non-default sort overrides palette order', () => {
    const res = queryAtlas(index, parseAtlasQuery('?palette=palette/bioswale-bottom&paletteMin=25&paletteMode=from&sortProjects=size'));
    const sizes = res.projects.map((p) => p.record.card.sizeAcres as number | undefined).filter((n) => n !== undefined);
    expect(sizes).toEqual([...sizes].sort((a, b) => b! - a!));
  });
});

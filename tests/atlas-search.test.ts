// Structured search autocomplete, free-text fallback, and active filter chips (A1, #98).
import { describe, expect, it } from 'vitest';
import {
  emptyAtlasQuery,
  parseAtlasQuery,
  queryAtlas,
} from '../lib/atlas-query';
import {
  applyAtlasSuggestion,
  atlasActiveChips,
  buildAtlasSearch,
  clearAllAtlasFilters,
  removeAtlasChip,
  searchAtlasHits,
  suggestAtlas,
} from '../lib/atlas-search';
import { buildData } from '../lib/build-data';
import { FIXTURES } from './helpers';

const index = buildData({ dataRoot: FIXTURES }).index;
const searcher = buildAtlasSearch(index);

describe('Atlas structured search autocomplete', () => {
  it('returns no suggestions for empty or whitespace input', () => {
    expect(suggestAtlas(searcher, '', emptyAtlasQuery())).toEqual([]);
    expect(suggestAtlas(searcher, '   ', emptyAtlasQuery())).toEqual([]);
  });

  it('matches Species by common name and botanical name and applies species=<key>', () => {
    const groups = suggestAtlas(searcher, 'vine maple', emptyAtlasQuery());
    const speciesGroup = groups.find((g) => g.kind === 'species');
    expect(speciesGroup).toBeDefined();
    expect(speciesGroup?.label).toBe('Species');
    const vineMaple = speciesGroup?.items.find((i) => i.kind === 'species' && i.key === 'plant/acer-circinatum');
    expect(vineMaple).toBeDefined();
    expect(vineMaple?.label).toMatch(/vine maple/i);
    expect(vineMaple?.sublabel).toBe('Acer circinatum');

    const next = applyAtlasSuggestion(emptyAtlasQuery(), vineMaple!);
    expect(next.species).toEqual(['plant/acer-circinatum']);

    // Once active, suggestion reflects active: true and re-selecting toggles it off.
    const activeGroups = suggestAtlas(searcher, 'Acer circinatum', next);
    const activeItem = activeGroups
      .find((g) => g.kind === 'species')
      ?.items.find((i) => i.kind === 'species' && i.key === 'plant/acer-circinatum');
    expect(activeItem?.active).toBe(true);
    expect(applyAtlasSuggestion(next, activeItem!).species).toEqual([]);
  });

  it('matches Projects by name or place and sets detail modal key by default', () => {
    const firstProject = index.records.find((r) => r.type === 'project')!;
    const groups = suggestAtlas(searcher, firstProject.name.split(' ')[0], emptyAtlasQuery());
    const projectGroup = groups.find((g) => g.kind === 'project');
    expect(projectGroup?.label).toBe('Projects');
    const match = projectGroup?.items.find((i) => i.kind === 'project' && i.key === firstProject.key);
    expect(match).toBeDefined();

    const next = applyAtlasSuggestion(emptyAtlasQuery(), match!);
    expect(next.extra.detail).toBe(firstProject.key);
  });

  it('matches Regions (States and Ecoregions) and toggles geo.state / geo.ecoregion', () => {
    const waGroups = suggestAtlas(searcher, 'Washington', emptyAtlasQuery());
    const wa = waGroups
      .find((g) => g.kind === 'region')
      ?.items.find((i) => i.kind === 'region' && i.facetKey === 'geo.state' && i.value === 'WA');
    expect(wa).toBeDefined();
    expect(wa?.sublabel).toBe('State');
    expect(applyAtlasSuggestion(emptyAtlasQuery(), wa!).filters['geo.state']).toEqual(['WA']);

    const ecoFacet = index.facets.find((f) => f.key === 'project.ecoregion')!;
    const firstEco = ecoFacet.values[0];
    const ecoGroups = suggestAtlas(searcher, firstEco.label.split(' ')[0], emptyAtlasQuery());
    const eco = ecoGroups
      .find((g) => g.kind === 'region')
      ?.items.find((i) => i.kind === 'region' && i.facetKey === 'geo.ecoregion' && i.value === firstEco.id);
    expect(eco).toBeDefined();
    expect(eco?.sublabel).toBe('Ecoregion');
    expect(applyAtlasSuggestion(emptyAtlasQuery(), eco!).filters['geo.ecoregion']).toEqual([firstEco.id]);
  });

  it('matches Traits & Types (form, sun, projectType) and toggles their facet values', () => {
    const shadeGroups = suggestAtlas(searcher, 'shade', emptyAtlasQuery());
    const shade = shadeGroups
      .find((g) => g.kind === 'trait')
      ?.items.find((i) => i.kind === 'trait' && i.facetKey === 'plant.sun' && i.value === 'shade');
    expect(shade).toBeDefined();
    expect(applyAtlasSuggestion(emptyAtlasQuery(), shade!).filters['plant.sun']).toEqual(['shade']);

    const streetGroups = suggestAtlas(searcher, 'streetscape', emptyAtlasQuery());
    const street = streetGroups
      .find((g) => g.kind === 'trait')
      ?.items.find((i) => i.kind === 'trait' && i.facetKey === 'project.projectType' && i.value === 'streetscape');
    expect(street).toBeDefined();
    expect(applyAtlasSuggestion(emptyAtlasQuery(), street!).filters['project.projectType']).toEqual(['streetscape']);
  });

  it('matches Standard palettes and toggles extra.palette', () => {
    const firstPalette = index.records.find((r) => r.type === 'palette')!;
    const groups = suggestAtlas(searcher, firstPalette.name.split(' ')[0], emptyAtlasQuery());
    const palGroup = groups.find((g) => g.kind === 'palette');
    expect(palGroup?.label).toBe('Standard palettes');
    const pal = palGroup?.items.find((i) => i.kind === 'palette' && i.key === firstPalette.key);
    expect(pal).toBeDefined();

    const applied = applyAtlasSuggestion(emptyAtlasQuery(), pal!);
    expect(applied.extra.palette).toBe(firstPalette.key);
    // Re-selecting clears palette and its companion params.
    const withMin = { ...applied, extra: { ...applied.extra, paletteMin: '75', paletteMode: 'compliance' } };
    const cleared = applyAtlasSuggestion(withMin, { ...pal!, active: true });
    expect(cleared.extra.palette).toBeUndefined();
    expect(cleared.extra.paletteMin).toBeUndefined();
    expect(cleared.extra.paletteMode).toBeUndefined();
  });

  it('preserves canonical group order and omits empty groups', () => {
    // Broad term matching multiple kinds
    const groups = suggestAtlas(searcher, 'a', emptyAtlasQuery(), 2);
    const kinds = groups.map((g) => g.kind);
    const order = ['species', 'project', 'region', 'trait', 'palette'];
    const indices = kinds.map((k) => order.indexOf(k));
    expect(indices).toEqual([...indices].sort((a, b) => a - b));
    for (const g of groups) {
      expect(g.items.length).toBeGreaterThan(0);
      expect(g.items.length).toBeLessThanOrEqual(2);
    }
  });
});

describe('Atlas free-text fallback', () => {
  it('returns null when q is blank and narrows species or projects via queryAtlas', () => {
    expect(searchAtlasHits(searcher, '')).toBeNull();
    expect(searchAtlasHits(searcher, '  ')).toBeNull();

    const plantHits = searchAtlasHits(searcher, 'Acer');
    expect(plantHits).toContain('plant/acer-circinatum');
    const res = queryAtlas(index, { ...emptyAtlasQuery(), q: 'Acer' }, { searchHits: plantHits });
    expect(res.plantFilterActive).toBe(true);
    expect(res.species.some((s) => s.record.key === 'plant/acer-circinatum')).toBe(true);
    expect(res.projects.length).toBeGreaterThan(0);
  });
});

describe('Atlas active filter chips', () => {
  it('builds removable chips in canonical order and removes individual chips cleanly', () => {
    const firstPalette = index.records.find((r) => r.type === 'palette')!;
    const q = parseAtlasQuery(
      `?q=maple&species=plant/acer-circinatum&geo.state=WA&plant.sun=shade&project.projectType=streetscape` +
      `&area=-122.5,47.4;-122.1,47.4;-122.1,47.8&palette=${firstPalette.key}&paletteMin=75&center=-122.3,47.6&zoom=7`,
    );
    const chips = atlasActiveChips(index, q);
    expect(chips.map((c) => c.kind)).toEqual(['search', 'species', 'filter', 'area', 'palette', 'filter', 'filter']);
    expect(chips[0].label).toBe('Search: "maple"');
    expect(chips[1].label).toContain('Acer circinatum');
    expect(chips[2].label).toBe('State: Washington');
    expect(chips[3].label).toBe('Area: drawn polygon');
    expect(chips[4].label).toBe(`Palette: ${firstPalette.name} (≥ 75%)`);
    expect(chips[5].label).toBe('Sun: Shade');
    expect(chips[6].label).toBe('Project type: Streetscape');

    // Remove one chip at a time.
    const withoutSearch = removeAtlasChip(q, chips[0]);
    expect(withoutSearch.q).toBe('');
    expect(withoutSearch.species).toEqual(['plant/acer-circinatum']);

    const withoutPalette = removeAtlasChip(q, chips[4]);
    expect(withoutPalette.extra.palette).toBeUndefined();
    expect(withoutPalette.extra.paletteMin).toBeUndefined();
    expect(withoutPalette.extra.area).toBeDefined();

    // Clear all removes all filters but preserves map camera.
    const cleared = clearAllAtlasFilters(q);
    expect(atlasActiveChips(index, cleared)).toEqual([]);
    expect(cleared.extra.center).toBe('-122.3,47.6');
    expect(cleared.extra.zoom).toBe('7');
  });
});

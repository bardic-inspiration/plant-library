// The A1 Atlas shell's pure parts (#99): combined suggestions, what the map draws, and row highlights.
import { describe, expect, it } from 'vitest';
import { emptyAtlasQuery, parseAtlasQuery, projectsListing, queryAtlas } from '../lib/atlas-query';
import { applyAtlasSuggestion, buildAtlasSearch, combinedSuggestion, suggestAtlas } from '../lib/atlas-search';
import { atlasMapResults, highlightFeatures, projectFeatures } from '../lib/map-data';
import { buildData } from '../lib/build-data';
import { FIXTURES } from './helpers';

const index = buildData({ dataRoot: FIXTURES }).index;
const searcher = buildAtlasSearch(index);

describe('combined suggestions (Flagship Task 2 in one pick)', () => {
  it('reads "grasses in Washington" as Form: Grass or grasslike and State: Washington', () => {
    const s = combinedSuggestion(searcher, 'grasses in Washington', emptyAtlasQuery());
    expect(s?.kind).toBe('combined');
    if (s?.kind !== 'combined') return;
    expect(s.parts.map((p) => `${p.facetKey}=${p.value}`)).toEqual(['plant.form=graminoid', 'geo.state=WA']);
    expect(s.label).toBe('Grass or grasslike · Washington');
    const q = applyAtlasSuggestion(emptyAtlasQuery(), s);
    expect(q.filters).toEqual({ 'plant.form': ['graminoid'], 'geo.state': ['WA'] });
  });

  it('takes codes and plurals, and leads the suggestion groups', () => {
    const groups = suggestAtlas(searcher, 'shrubs in OR', emptyAtlasQuery());
    expect(groups[0].kind).toBe('combined');
    expect(groups[0].label).toBe('Combined filters');
    expect(groups[0].items[0].label).toBe('Shrub · Oregon');
  });

  it('needs every word to name a value, and at least two values', () => {
    expect(combinedSuggestion(searcher, 'vine maple', emptyAtlasQuery())).toBeUndefined();
    expect(combinedSuggestion(searcher, 'grass zzz', emptyAtlasQuery())).toBeUndefined();
    expect(combinedSuggestion(searcher, 'plants in Washington', emptyAtlasQuery())).toBeUndefined();
    expect(combinedSuggestion(searcher, 'Washington washington', emptyAtlasQuery())).toBeUndefined();
  });

  it('adds parts not yet checked and never unchecks one', () => {
    const start = parseAtlasQuery('geo.state=WA');
    const s = combinedSuggestion(searcher, 'grass in Washington', start)!;
    expect(s.active).toBe(false);
    const q = applyAtlasSuggestion(start, s);
    expect(q.filters['geo.state']).toEqual(['WA']);
    expect(q.filters['plant.form']).toEqual(['graminoid']);
    const again = combinedSuggestion(searcher, 'grass in Washington', q)!;
    expect(again.active).toBe(true);
    expect(applyAtlasSuggestion(q, again).filters).toEqual(q.filters);
  });
});

describe('the Atlas map', () => {
  it('draws exactly the Projects panel, sized by matched quantity only with plant filters', () => {
    const all = queryAtlas(index, emptyAtlasQuery());
    const drawnAll = atlasMapResults(all);
    expect([...drawnAll.projects.keys()].sort()).toEqual(all.projects.filter((p) => p.record.card.location).map((p) => p.record.key).sort());
    expect([...drawnAll.projects.values()].every((v) => v.quantity === undefined)).toBe(true);

    const one = queryAtlas(index, parseAtlasQuery('species=plant/acer-circinatum'));
    const fc = projectFeatures(index.records, atlasMapResults(one));
    expect(fc.features.map((f) => f.properties.key).sort()).toEqual(one.projects.map((p) => p.record.key).sort());
    for (const f of fc.features) {
      const row = one.projects.find((p) => p.record.key === f.properties.key)!;
      expect(f.properties.quantity).toBe(row.matchedQuantity);
    }
  });

  it('draws nothing for zero matching projects', () => {
    const none = queryAtlas(index, parseAtlasQuery('q=zzzzzz'), { searchHits: [] });
    expect(atlasMapResults(none).projects.size).toBe(0);
  });

  it('highlights a hovered species through the matching projects that list it', () => {
    const r = queryAtlas(index, emptyAtlasQuery());
    const key = r.species[0].record.key;
    const listing = projectsListing(r.projects, key);
    expect(listing.length).toBe(r.species[0].projects);
    expect(highlightFeatures(index.records, listing).features.map((f) => f.properties.key).sort()).toEqual([...listing].sort());
    expect(highlightFeatures(index.records, []).features).toEqual([]);
  });
});

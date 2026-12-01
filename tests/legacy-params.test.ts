// v1 query parameters on the Atlas (spec/v1.0.0/migration.md, Query parameter compatibility): every legacy parameter maps.
import { describe, expect, it } from 'vitest';
import { LEGACY_DROPPED_PARAMS, LEGACY_FILTER_PARAMS, legacyAtlasParams } from '../lib/filter';
import { parseAtlasQuery, serializeAtlasQuery } from '../lib/atlas-query';

const legacy = (search: string) => legacyAtlasParams(search).toString();

describe('legacyAtlasParams', () => {
  it('drops `type` and `view`, whatever their value', () => {
    expect(LEGACY_DROPPED_PARAMS).toEqual(['type', 'view']);
    for (const v of ['plant', 'project', 'palette']) expect(legacy(`type=${v}&plant.form=tree`)).toBe('plant.form=tree');
    for (const v of ['list', 'map']) expect(legacy(`view=${v}&q=fern`)).toBe('q=fern');
  });

  it('turns `bbox` into the rectangle as a Drawn area, and drops an invalid one', () => {
    expect(legacy('bbox=-122.6,47.3,-122.0,47.9')).toBe(new URLSearchParams({ area: '-122.6,47.3;-122,47.3;-122,47.9;-122.6,47.9' }).toString());
    expect(legacy('bbox=-122,47.9,-122.6,47.3&q=a')).toBe('q=a');
    expect(legacy('bbox=nonsense')).toBe('');
  });

  it('lets a valid `area` win over `bbox`, and a `bbox` replace an invalid `area`', () => {
    const area = '-123,47;-122,47;-122,48';
    expect(legacyAtlasParams(`area=${area}&bbox=-122.6,47.3,-122.0,47.9`).get('area')).toBe(area);
    expect(legacyAtlasParams('area=bad&bbox=-122.6,47.3,-122.0,47.9').getAll('area')).toEqual(['-122.6,47.3;-122,47.3;-122,47.9;-122.6,47.9']);
  });

  it('maps the v1 state and ecoregion facets, of projects and of plants, onto the spatial filters', () => {
    expect(LEGACY_FILTER_PARAMS).toMatchObject({
      'project.state': 'geo.state',
      'plant.usedInState': 'geo.state',
      'project.ecoregion': 'geo.ecoregion',
      'plant.usedInEcoregion': 'geo.ecoregion',
    });
    expect(legacy('project.state=WA')).toBe('geo.state=WA');
    expect(legacy('plant.usedInState=OR')).toBe('geo.state=OR');
    expect(legacy('project.ecoregion=2')).toBe('geo.ecoregion=2');
    expect(legacy('plant.usedInEcoregion=2')).toBe('geo.ecoregion=2');
    // Both v1 keys naming one region, and the Atlas key itself, give it once.
    expect(legacy('project.state=WA&plant.usedInState=WA&geo.state=WA&plant.usedInState=OR')).toBe('geo.state=WA&geo.state=OR');
  });

  it('maps `project.usesPlant` onto the species selection', () => {
    expect(legacy('project.usesPlant=plant%2Facer-circinatum')).toBe('species=plant%2Facer-circinatum');
    expect(legacy('project.usesPlant=plant%2Fa&species=plant%2Fa&species=plant%2Fb')).toBe('species=plant%2Fa&species=plant%2Fb');
  });

  it('opens the project `plant.usedOn` names, unless a detail is already open', () => {
    expect(legacy('plant.usedOn=project%2Fbothell-main-st')).toBe('detail=project%2Fbothell-main-st');
    expect(legacy('plant.usedOn=project%2Fa&plant.usedOn=project%2Fb')).toBe('detail=project%2Fa');
    expect(legacy('detail=plant%2Fx&plant.usedOn=project%2Fa')).toBe('detail=plant%2Fx');
    expect(legacy('plant.usedOn=not-a-project')).toBe('');
  });

  it('keeps every other parameter as it is, in order', () => {
    expect(legacy('q=fern&plant.form=tree&palette=palette%2Fx&center=-122%2C47&zoom=7')).toBe('q=fern&plant.form=tree&palette=palette%2Fx&center=-122%2C47&zoom=7');
  });
});

describe('a v1 link on the Atlas', () => {
  it('a redirected /map/ link lands on the equivalent Atlas view (spec case)', () => {
    expect(serializeAtlasQuery(parseAtlasQuery('?plant.form=graminoid&project.state=WA'))).toBe(serializeAtlasQuery(parseAtlasQuery('?plant.form=graminoid&geo.state=WA')));
  });

  it('a `bbox` with `type=project` opens with that rectangle as a Drawn area (spec case)', () => {
    const q = parseAtlasQuery('?bbox=-122.6,47.3,-122.0,47.9&type=project');
    expect(q.extra).toEqual({ area: '-122.6,47.3;-122,47.3;-122,47.9;-122.6,47.9' });
    expect(q.filters).toEqual({});
  });

  it('carries a species, a project detail, and regions through to the query', () => {
    const q = parseAtlasQuery('project.usesPlant=plant/acer-circinatum&plant.usedOn=project/bothell-main-st&plant.usedInEcoregion=2&view=map');
    expect(q.species).toEqual(['plant/acer-circinatum']);
    expect(q.filters).toEqual({ 'geo.ecoregion': ['2'] });
    expect(q.extra).toEqual({ detail: 'project/bothell-main-st' });
  });
});

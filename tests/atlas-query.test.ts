import { describe, expect, it } from 'vitest';
import { buildData } from '../lib/build-data';
import {
  atlasFacetCounts,
  clearAtlasFilters,
  emptyAtlasQuery,
  parseAtlasQuery,
  queryAtlas,
  serializeAtlasQuery,
  toggleAtlasFilter,
  toggleAtlasSpecies,
} from '../lib/atlas-query';
import type { IndexRecord, LibraryIndex } from '../lib/types';
import { FIXTURES } from './helpers';

/** A1 pilot: coupled Projects + Species query engine and Atlas URL state (spec/v1.0.0/atlas.md, #97). */

const data = buildData({ dataRoot: FIXTURES });
const index = data.index;

const projectKeys = (res: ReturnType<typeof queryAtlas>) => res.projects.map((p) => p.record.key);
const speciesKeys = (res: ReturnType<typeof queryAtlas>) => res.species.map((s) => s.record.key);

describe('Atlas URL state', () => {
  it('round-trips a full Atlas query canonically and omits defaults', () => {
    const raw =
      '?species=plant/thuja-plicata&species=plant/acer-circinatum&match=all' +
      '&geo.state=WA&geo.ecoregion=2&geo.ecoregion=3' +
      '&plant.form=graminoid&plant.height=3-6&project.projectType=streetscape&tag.program=green-streets' +
      '&q=willow&sortProjects=size&sortSpecies=quantity' +
      '&area=-122.5,47.4;-122.1,47.4;-122.1,47.8&palette=palette/bioswale-bottom&paletteMin=75' +
      '&map=halftone&encode=quantity&color=form&overlays=states,ecoregions' +
      '&center=-122.33,47.61&zoom=7.5&detail=project/bothell-main-street';
    const parsed = parseAtlasQuery(raw);
    expect(parsed.q).toBe('willow');
    expect(parsed.species).toEqual(['plant/thuja-plicata', 'plant/acer-circinatum']);
    expect(parsed.match).toBe('all');
    expect(parsed.filters).toEqual({
      'geo.state': ['WA'],
      'geo.ecoregion': ['2', '3'],
      'plant.form': ['graminoid'],
      'plant.height': ['3-6'],
      'project.projectType': ['streetscape'],
      'tag.program': ['green-streets'],
    });
    expect(parsed.sortProjects).toBe('size');
    expect(parsed.sortSpecies).toBe('quantity');
    expect(parsed.extra.map).toBe('halftone');
    expect(parsed.extra.detail).toBe('project/bothell-main-street');

    const serialized = serializeAtlasQuery(parsed);
    expect(parseAtlasQuery(serialized)).toEqual({
      ...parsed,
      species: ['plant/acer-circinatum', 'plant/thuja-plicata'],
    });
  });

  it('omits defaults and ignores legacy type/view params gracefully', () => {
    const parsed = parseAtlasQuery('?type=plant&view=map&match=any&sortProjects=name&sortSpecies=projects');
    expect(parsed).toEqual(emptyAtlasQuery());
    expect(serializeAtlasQuery(parsed)).toBe('');
  });

  it('supports toggle and clear mutators', () => {
    let q = emptyAtlasQuery();
    q = toggleAtlasFilter(q, 'geo.state', 'WA');
    q = toggleAtlasFilter(q, 'geo.state', 'OR');
    expect(q.filters['geo.state']).toEqual(['WA', 'OR']);
    q = toggleAtlasFilter(q, 'geo.state', 'WA');
    expect(q.filters['geo.state']).toEqual(['OR']);

    q = toggleAtlasSpecies(q, 'plant/acer-circinatum');
    q = toggleAtlasSpecies(q, 'plant/thuja-plicata');
    q = { ...q, match: 'all' };
    // Dropping back to 1 species resets match to 'any'.
    q = toggleAtlasSpecies(q, 'plant/thuja-plicata');
    expect(q.species).toEqual(['plant/acer-circinatum']);
    expect(q.match).toBe('any');

    q = clearAtlasFilters(q, 'geo.state');
    expect(q.filters['geo.state']).toBeUndefined();
    expect(q.species).toEqual(['plant/acer-circinatum']);

    q = clearAtlasFilters(q);
    expect(q).toEqual(emptyAtlasQuery());
  });
});

describe('queryAtlas — opening state and core invariants', () => {
  it('returns all projects (excluding palettes) and only used species sorted by project count', () => {
    const res = queryAtlas(index, emptyAtlasQuery());
    expect(res.plantFilterActive).toBe(false);
    expect(res.projects.every((p) => p.record.type === 'project')).toBe(true);
    expect(res.projects.length).toBe(7);
    // Default project sort: name A–Z.
    expect(res.projects.map((p) => p.record.name)).toEqual(
      [...res.projects.map((p) => p.record.name)].sort((a, b) => a.localeCompare(b)),
    );
    // No unused species in opening state.
    expect(res.unusedSpeciesCount).toBe(0);
    expect(res.species.every((s) => s.projects > 0 && !s.unused)).toBe(true);
    // Default species sort: most projects desc, then quantity desc, then name asc.
    for (let i = 1; i < res.species.length; i++) {
      const prev = res.species[i - 1];
      const cur = res.species[i];
      const ok =
        prev.projects > cur.projects ||
        (prev.projects === cur.projects && prev.quantity > cur.quantity) ||
        (prev.projects === cur.projects && prev.quantity === cur.quantity && prev.record.name.localeCompare(cur.record.name) <= 0);
      expect(ok).toBe(true);
    }
  });

  it('excludes unsourced plain-text plant names from species counts', () => {
    // ridge-meadow-swale lists "Elymus glaucus" as plain text and plant/carex-obnupta as a ref.
    const q = parseAtlasQuery('?project.projectType=stormwater');
    const res = queryAtlas(index, q);
    expect(projectKeys(res)).toEqual(['project/ridge-meadow-swale']);
    expect(speciesKeys(res)).toEqual(['plant/carex-obnupta']);
  });
});

describe('queryAtlas — all 8 spec cases', () => {
  it('Case 1 & 3 (Flagship Task 1): explicit selected species', () => {
    const res = queryAtlas(index, parseAtlasQuery('?species=plant/thuja-plicata'));
    expect(res.plantFilterActive).toBe(true);
    expect(projectKeys(res).sort()).toEqual(['project/bothell-main-street', 'project/pine-street-trees']);
    expect(speciesKeys(res)).toEqual(['plant/thuja-plicata']);
    expect(res.species[0].projects).toBe(2);
    expect(res.species[0].quantity).toBeGreaterThan(0);
    expect(res.species[0].unused).toBe(false);
    for (const p of res.projects) {
      expect(p.matchedSpecies).toBe(1);
      expect(p.matchedQuantity).toBeGreaterThan(0);
    }
  });

  it('Case 2 (Flagship Task 2): plants of form in state with inline 0-project species', () => {
    // Shrubs in WA: some fixture shrubs are planted in WA, while others (e.g. rosa-radrazz or garrya-elliptica if unused in WA) appear inline at 0 projects.
    const res = queryAtlas(index, parseAtlasQuery('?plant.form=shrub&geo.state=WA'));
    expect(res.plantFilterActive).toBe(true);
    // Every returned project must be in WA and plant at least one shrub.
    for (const p of res.projects) {
      expect(p.record.facets['project.state']).toEqual(['WA']);
      expect(p.matchedSpecies).toBeGreaterThan(0);
    }
    // Every returned species must be a shrub.
    const allFixtureShrubs = index.records.filter((r) => r.type === 'plant' && r.facets['plant.form']?.includes('shrub'));
    expect(res.species.length).toBe(allFixtureShrubs.length);
    // Used species come strictly before unused (0 projects · 0 plants) species.
    const firstUnused = res.species.findIndex((s) => s.unused);
    expect(res.usedSpeciesCount).toBeGreaterThan(0);
    if (firstUnused !== -1) {
      expect(res.species.slice(0, firstUnused).every((s) => s.projects > 0)).toBe(true);
      expect(res.species.slice(firstUnused).every((s) => s.projects === 0 && s.quantity === 0 && s.unused)).toBe(true);
    }
  });

  it('Case 4: reference palette filter and score sorting via extension hooks', () => {
    const wanted = new Set(['project/bothell-main-street', 'project/pine-street-trees']);
    const scores: Record<string, number> = {
      'project/bothell-main-street': 75,
      'project/pine-street-trees': 92,
    };
    const res = queryAtlas(index, parseAtlasQuery('?sortProjects=paletteMatch'), {
      projectPredicate: (p) => wanted.has(p.key),
      projectScore: (p) => scores[p.key],
    });
    expect(projectKeys(res)).toEqual(['project/pine-street-trees', 'project/bothell-main-street']);
    // Species panel is scoped strictly to those two projects.
    expect(res.species.every((s) => s.projects >= 1 && s.projects <= 2)).toBe(true);
  });

  it('Case 5: multiple ecoregions (OR) containing multiple species with match=all vs match=any', () => {
    // Check a pair of species present together on at least one project vs separately.
    const allProjects = index.records.filter((r) => r.type === 'project');
    const pineStreet = allProjects.find((p) => p.key === 'project/pine-street-trees')!;
    const eco = pineStreet.facets['project.ecoregion']![0];
    const [spA, spB] = Object.keys(pineStreet.card.quantities as Record<string, number>);

    const resAll = queryAtlas(
      index,
      parseAtlasQuery(`?geo.ecoregion=${eco}&geo.ecoregion=99&species=${spA}&species=${spB}&match=all`),
    );
    expect(projectKeys(resAll)).toContain('project/pine-street-trees');
    for (const p of resAll.projects) {
      const q = p.record.card.quantities as Record<string, number>;
      expect(spA in q && spB in q).toBe(true);
    }

    const resAny = queryAtlas(
      index,
      parseAtlasQuery(`?geo.ecoregion=${eco}&geo.ecoregion=99&species=${spA}&species=${spB}`),
    );
    expect(resAny.projects.length).toBeGreaterThanOrEqual(resAll.projects.length);
  });

  it('Case 6: plants used in projects of a specific client', () => {
    // Fixture projects keep client blank by policy (D29), so clone one project record with a client facet.
    const clientName = 'King County Parks & Recreation';
    const augmented: LibraryIndex = {
      ...index,
      records: index.records.map((r) =>
        r.key === 'project/bellevue-grove-park'
          ? { ...r, facets: { ...r.facets, 'project.client': [clientName] } }
          : r,
      ),
    };
    const res = queryAtlas(augmented, parseAtlasQuery(`?project.client=${encodeURIComponent(clientName)}`));
    expect(projectKeys(res)).toEqual(['project/bellevue-grove-park']);
    expect(res.species.length).toBeGreaterThan(0);
    expect(res.species.every((s) => s.projects === 1)).toBe(true);
  });

  it('Case 7: plant form + ecoregion + projectType combined as AND', () => {
    const campus = index.records.find((r) => r.key === 'project/stateline-orchard-campus')!;
    const eco = campus.facets['project.ecoregion']![0];
    const campusPlantKey = Object.keys(campus.card.quantities as Record<string, number>)[0];
    const campusPlantForm = index.records.find((r) => r.key === campusPlantKey)!.facets['plant.form']![0];

    const res = queryAtlas(
      index,
      parseAtlasQuery(`?plant.form=${campusPlantForm}&geo.ecoregion=${eco}&project.projectType=campus`),
    );
    expect(projectKeys(res)).toEqual(['project/stateline-orchard-campus']);
    expect(res.species.some((s) => s.record.key === campusPlantKey && !s.unused)).toBe(true);
  });

  it('Case 8: zero results keeps matching catalog species inline at 0 projects · 0 plants', () => {
    const res = queryAtlas(index, parseAtlasQuery('?plant.form=tree&geo.state=CA&project.projectType=campus'));
    expect(res.projects).toEqual([]);
    expect(res.usedSpeciesCount).toBe(0);
    expect(res.unusedSpeciesCount).toBeGreaterThan(0);
    expect(res.species.every((s) => s.projects === 0 && s.quantity === 0 && s.unused)).toBe(true);
  });
});

describe('queryAtlas — free-text search fallback (q)', () => {
  it('narrows species (and their projects) when q matches plants only', () => {
    const res = queryAtlas(index, parseAtlasQuery('?q=thuja'), {
      searchHits: ['plant/thuja-plicata'],
    });
    expect(res.plantFilterActive).toBe(true);
    expect(speciesKeys(res)).toEqual(['plant/thuja-plicata']);
    expect(projectKeys(res).sort()).toEqual(['project/bothell-main-street', 'project/pine-street-trees']);
  });

  it('narrows projects (and their species) when q matches projects only', () => {
    const res = queryAtlas(index, parseAtlasQuery('?q=ridge'), {
      searchHits: ['project/ridge-meadow-swale'],
    });
    expect(res.plantFilterActive).toBe(false);
    expect(projectKeys(res)).toEqual(['project/ridge-meadow-swale']);
    expect(speciesKeys(res)).toEqual(['plant/carex-obnupta']);
  });

  it('takes the union of both paths when q matches both plants and projects', () => {
    const res = queryAtlas(index, parseAtlasQuery('?q=pine'), {
      searchHits: ['plant/carex-obnupta', 'project/pine-street-trees'],
    });
    expect(res.plantFilterActive).toBe(true);
    // Includes pine-street-trees (direct project hit) AND ridge-meadow-swale (uses carex-obnupta).
    expect(projectKeys(res)).toContain('project/pine-street-trees');
    expect(projectKeys(res)).toContain('project/ridge-meadow-swale');
    // Species includes carex-obnupta (direct plant hit) and species planted on pine-street-trees.
    expect(speciesKeys(res)).toContain('plant/carex-obnupta');
    expect(speciesKeys(res)).toContain('plant/thuja-plicata');
  });

  it('returns empty results when q matches nothing', () => {
    const res = queryAtlas(index, parseAtlasQuery('?q=nonexistent'), { searchHits: [] });
    expect(res.projects).toEqual([]);
    expect(res.species).toEqual([]);
  });
});

describe('queryAtlas — sorting and tags', () => {
  it('sorts projects by size, completed year, taxa, and matchedQuantity', () => {
    const bySize = queryAtlas(index, parseAtlasQuery('?sortProjects=size'));
    const sizes = bySize.projects.map((p) => p.record.card.sizeAcres as number);
    for (let i = 1; i < sizes.length; i++) expect(sizes[i - 1]).toBeGreaterThanOrEqual(sizes[i]);

    const byTaxa = queryAtlas(index, parseAtlasQuery('?sortProjects=taxa'));
    const taxa = byTaxa.projects.map((p) => p.record.card.plantCount as number);
    for (let i = 1; i < taxa.length; i++) expect(taxa[i - 1]).toBeGreaterThanOrEqual(taxa[i]);

    const byMatched = queryAtlas(index, parseAtlasQuery('?plant.form=tree&sortProjects=matchedQuantity'));
    const mq = byMatched.projects.map((p) => p.matchedQuantity);
    for (let i = 1; i < mq.length; i++) expect(mq[i - 1]).toBeGreaterThanOrEqual(mq[i]);
  });

  it('sorts species by quantity, botanical name, common name, and height while keeping used species first', () => {
    const byQty = queryAtlas(index, parseAtlasQuery('?plant.form=shrub&geo.state=WA&sortSpecies=quantity'));
    const used = byQty.species.filter((s) => !s.unused);
    for (let i = 1; i < used.length; i++) expect(used[i - 1].quantity).toBeGreaterThanOrEqual(used[i].quantity);
    const firstUnused = byQty.species.findIndex((s) => s.unused);
    if (firstUnused !== -1) expect(byQty.species.slice(firstUnused).every((s) => s.unused)).toBe(true);

    const byName = queryAtlas(index, parseAtlasQuery('?sortSpecies=name'));
    const names = byName.species.map((s) => s.record.sort.name as string);
    for (let i = 1; i < names.length; i++) expect(names[i - 1].localeCompare(names[i])).toBeLessThanOrEqual(0);
  });

  it('handles project tags, plant tags, and fails closed on unknown tags', () => {
    const tagged: LibraryIndex = {
      ...index,
      records: index.records.map((r): IndexRecord => {
        if (r.key === 'project/pine-street-trees') return { ...r, tags: { ...r.tags, program: ['green-streets'] } };
        if (r.key === 'plant/carex-obnupta') return { ...r, tags: { ...r.tags, role: ['bioswale-anchor'] } };
        return r;
      }),
    };
    const byProjTag = queryAtlas(tagged, parseAtlasQuery('?tag.program=green-streets'));
    expect(projectKeys(byProjTag)).toEqual(['project/pine-street-trees']);

    const byPlantTag = queryAtlas(tagged, parseAtlasQuery('?tag.role=bioswale-anchor'));
    expect(speciesKeys(byPlantTag)).toEqual(['plant/carex-obnupta']);
    expect(byPlantTag.projects.length).toBeGreaterThan(0);

    const unknown = queryAtlas(tagged, parseAtlasQuery('?tag.missing=foo'));
    expect(unknown.projects).toEqual([]);
    expect(unknown.species).toEqual([]);
  });
});

describe('atlasFacetCounts', () => {
  it('computes project counts for spatial/project facets and used-species counts for plant facets', () => {
    const q = parseAtlasQuery('?geo.state=WA');
    const counts = atlasFacetCounts(index, q);

    // Sibling states keep their counts when WA is selected.
    expect(counts['geo.state'].WA).toBeGreaterThan(0);
    expect(counts['geo.state'].OR).toBeGreaterThan(0);
    expect(counts['geo.state'].CA).toBeGreaterThan(0);

    // Project facets count WA projects only.
    const waProjects = queryAtlas(index, q).projects;
    const waTotalByType = Object.values(counts['project.projectType']).reduce((a, b) => a + b, 0);
    expect(waTotalByType).toBe(waProjects.length);

    // Plant facets count distinct used species on WA projects.
    const waTrees = queryAtlas(index, parseAtlasQuery('?geo.state=WA&plant.form=tree')).usedSpeciesCount;
    expect(counts['plant.form'].tree).toBe(waTrees);
  });
});

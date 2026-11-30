// Atlas filter tree structure (spec/v1.0.0/atlas.md#search-and-filter-building, #98).
import { describe, expect, it } from 'vitest';
import { atlasFacetCounts, emptyAtlasQuery, parseAtlasQuery } from '../lib/atlas-query';
import { atlasFilterTree, openAtStart, type TreeNode } from '../lib/filter-tree';
import { buildData } from '../lib/build-data';
import { FIXTURES } from './helpers';

const index = buildData({ dataRoot: FIXTURES }).index;

const buildTree = (search = '') => {
  const query = search ? parseAtlasQuery(search) : emptyAtlasQuery();
  const counts = atlasFacetCounts(index, query);
  return atlasFilterTree(index.facets, query, counts);
};

const find = (nodes: TreeNode[], id: string): TreeNode | undefined => {
  for (const n of nodes) {
    if (n.id === id) return n;
    if (n.kind === 'type' || n.kind === 'group') {
      const inner = find(n.children, id);
      if (inner) return inner;
    }
  }
  return undefined;
};

describe('Atlas filter tree', () => {
  it('groups into Spatial, Reference palette, Species, Projects, and Tags with no Type checkboxes', () => {
    const nodes = buildTree();
    expect(nodes.map((n) => n.id)).toEqual([
      'section:spatial',
      'section:palette',
      'section:species',
      'section:projects',
      'group:tags',
    ]);
    expect(nodes.map((n) => (n.kind === 'group' || n.kind === 'slot' ? n.label : ''))).toEqual([
      'Spatial',
      'Reference palette',
      'Species',
      'Projects',
      'Tags',
    ]);
    // No v1 type:* checkbox nodes anywhere.
    expect(nodes.some((n) => n.kind === 'type')).toBe(false);
    expect(find(nodes, 'type:plant')).toBeUndefined();
    expect(find(nodes, 'type:project')).toBeUndefined();
    expect(find(nodes, 'type:palette')).toBeUndefined();
  });

  it('removes redundant v1 Used in / Uses plant cross-filters and project location/palette facets', () => {
    const nodes = buildTree();
    expect(find(nodes, 'group:plant:usedIn')).toBeUndefined();
    expect(find(nodes, 'facet:plant.usedInState')).toBeUndefined();
    expect(find(nodes, 'facet:plant.usedOn')).toBeUndefined();
    expect(find(nodes, 'facet:project.usesPlant')).toBeUndefined();
    expect(find(nodes, 'group:project:location')).toBeUndefined();
    expect(find(nodes, 'facet:project.state')).toBeUndefined();
    expect(find(nodes, 'facet:project.ecoregion')).toBeUndefined();
    expect(find(nodes, 'facet:palette.sun')).toBeUndefined();
  });

  it('places geo.state, geo.ecoregion, and Drawn area slot inside Spatial with project counts', () => {
    const nodes = buildTree();
    const spatial = find(nodes, 'section:spatial');
    if (spatial?.kind !== 'group') throw new Error('missing Spatial section');
    expect(spatial.children.map((c) => c.id)).toEqual([
      'facet:geo.state',
      'facet:geo.ecoregion',
      'slot:drawn-area',
    ]);
    const stateNode = find(nodes, 'facet:geo.state');
    if (stateNode?.kind !== 'facet') throw new Error('missing geo.state facet');
    const wa = stateNode.values.find((v) => v.id === 'WA');
    expect(wa).toBeDefined();
    expect(wa?.label).toBe('Washington');
    expect(wa?.count).toBeGreaterThan(0);
  });

  it('opens at start exactly the sections, groups, facets, and slots holding active filters', () => {
    expect(openAtStart(buildTree())).toEqual(new Set());

    expect(openAtStart(buildTree('?geo.state=WA&plant.height=3-6'))).toEqual(
      new Set([
        'section:spatial',
        'facet:geo.state',
        'section:species',
        'group:plant:size',
        'facet:plant.height',
      ]),
    );

    expect(openAtStart(buildTree('?area=-122.5,47.4;-122.1,47.4;-122.1,47.8&palette=palette/bioswale-bottom'))).toEqual(
      new Set(['section:spatial', 'slot:drawn-area', 'section:palette']),
    );
  });
});

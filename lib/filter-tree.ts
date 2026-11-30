/**
 * The Library and Atlas filter trees (docs/site.md "Filter tree",
 * spec/v1.0.0/atlas.md "Search and filter-building"). Pure, so the UI
 * only renders the tree and keeps which nodes are open.
 */
import type { AtlasQuery } from './atlas-query';
import type { Query } from './filter';
import type { IndexFacet } from './types';

/** One checkable value: a facet's value, or a type as a value of the type filter. */
export interface ValueNode {
  id: string;
  label: string;
  count: number;
  selected: boolean;
}

export type TreeNode =
  /** A type: checking it is the type filter (offered when more than one type is indexed); inside it, its facets. */
  | { kind: 'type'; id: string; value: ValueNode; checkable: boolean; open: boolean; children: TreeNode[] }
  /** A top-level section or registry group, such as Spatial, Species, Size, or Tags. */
  | { kind: 'group'; id: string; label: string; open: boolean; topLevel?: boolean; children: TreeNode[] }
  /** A custom control slot (e.g. Drawn area in A2, Reference palette in A5). */
  | { kind: 'slot'; id: string; label: string; open: boolean; topLevel?: boolean; active?: boolean }
  | { kind: 'facet'; id: string; facet: IndexFacet; open: boolean; values: ValueNode[] };

type Counts = Record<string, Record<string, number>>;

const ATLAS_EXCLUDED_PROJECT_FACETS = new Set([
  'project.state',
  'project.county',
  'project.place',
  'project.ecoregion',
  'project.zone',
  'project.usesPlant',
]);

function facetNode(facet: IndexFacet, filters: Record<string, string[]>, counts: Counts): TreeNode {
  const selected = filters[facet.key] ?? [];
  const values = facet.values.map((v) => ({ id: v.id, label: v.label, count: counts[facet.key]?.[v.id] ?? 0, selected: selected.includes(v.id) }));
  return { kind: 'facet', id: `facet:${facet.key}`, facet, open: values.some((v) => v.selected), values };
}

/** Facets in index order, those sharing a group nested in one node where the group first appears. */
function grouped(facets: IndexFacet[], prefix: string, filters: Record<string, string[]>, counts: Counts): TreeNode[] {
  const out: TreeNode[] = [];
  const groups = new Map<string, Extract<TreeNode, { kind: 'group' }>>();
  for (const f of facets) {
    const node = facetNode(f, filters, counts);
    if (!f.group) {
      out.push(node);
      continue;
    }
    let g = groups.get(f.group);
    if (!g) {
      g = { kind: 'group', id: `group:${prefix}${f.group}`, label: f.groupLabel ?? f.group, open: false, children: [] };
      groups.set(f.group, g);
      out.push(g);
    }
    g.children.push(node);
    g.open ||= node.open;
  }
  return out;
}

/**
 * The v1 Library tree for an index and a query. A type's count is the type filter's (`counts.type`),
 * counted as any value is (`facetCounts` in lib/filter.ts). A node is `open` when it holds a selected
 * value; a checked type is open, and with one type indexed so is that type, since there is no other to choose.
 */
export function filterTree(facets: IndexFacet[], query: Query, counts: Counts): TreeNode[] {
  const typeFacet = facets.find((f) => f.key === 'type');
  const types = typeFacet?.values ?? [];
  const selectedTypes = query.filters.type ?? [];
  const nodes: TreeNode[] = types.map((t) => {
    const children = grouped(
      facets.filter((f) => f.type === t.id),
      `${t.id}:`,
      query.filters,
      counts,
    );
    return {
      kind: 'type',
      id: `type:${t.id}`,
      value: { id: t.id, label: t.label, count: counts.type?.[t.id] ?? 0, selected: selectedTypes.includes(t.id) },
      checkable: types.length > 1,
      open: types.length === 1 || selectedTypes.includes(t.id) || children.some((c) => c.open),
      children,
    };
  });
  const tags = facets.filter((f) => f.key.startsWith('tag.'));
  if (tags.length > 0) {
    const children = tags.map((f) => facetNode(f, query.filters, counts));
    nodes.push({ kind: 'group', id: 'group:tags', label: 'Tags', topLevel: true, open: children.some((c) => c.open), children });
  }
  return nodes;
}

/**
 * The Plant Atlas filter tree (`spec/v1.0.0/atlas.md#search-and-filter-building`):
 * disclosure-button tree grouped into Spatial, Reference palette (slot for A5),
 * Species, Projects, and Tags, with no top-level Type checkboxes and no redundant
 * `Used in` / `Uses plant` cross-filter groups.
 */
export function atlasFilterTree(facets: IndexFacet[], query: AtlasQuery, counts: Counts): TreeNode[] {
  const nodes: TreeNode[] = [];

  // 1. Spatial: State (`geo.state`), Ecoregion (`geo.ecoregion`), and Drawn area slot (A2).
  const spatialChildren: TreeNode[] = [];
  const stateFacet = facets.find((f) => f.key === 'project.state');
  if (stateFacet) {
    spatialChildren.push(
      facetNode(
        { key: 'geo.state', type: '*', label: 'State', values: stateFacet.values },
        query.filters,
        counts,
      ),
    );
  }
  const ecoFacet = facets.find((f) => f.key === 'project.ecoregion');
  if (ecoFacet) {
    spatialChildren.push(
      facetNode(
        { key: 'geo.ecoregion', type: '*', label: 'Ecoregion', values: ecoFacet.values },
        query.filters,
        counts,
      ),
    );
  }
  const hasArea = Boolean(query.extra.area);
  spatialChildren.push({ kind: 'slot', id: 'slot:drawn-area', label: 'Drawn area', open: hasArea, active: hasArea });
  nodes.push({
    kind: 'group',
    id: 'section:spatial',
    label: 'Spatial',
    topLevel: true,
    open: spatialChildren.some((c) => c.open),
    children: spatialChildren,
  });

  // 2. Reference palette (slot for A5).
  const hasPalette = Boolean(query.extra.palette);
  nodes.push({
    kind: 'slot',
    id: 'section:palette',
    label: 'Reference palette',
    topLevel: true,
    open: hasPalette,
    active: hasPalette,
  });

  // 3. Species (plant.* facets excluding redundant `usedIn` cross-filters).
  const plantFacets = facets.filter(
    (f) => f.type === 'plant' && f.group !== 'usedIn' && !f.key.startsWith('plant.usedIn') && f.key !== 'plant.usedOn',
  );
  if (plantFacets.length > 0) {
    const children = grouped(plantFacets, 'plant:', query.filters, counts);
    nodes.push({
      kind: 'group',
      id: 'section:species',
      label: 'Species',
      topLevel: true,
      open: children.some((c) => c.open),
      children,
    });
  }

  // 4. Projects (project.* facets excluding location group and redundant `usesPlant`).
  const projectFacets = facets.filter(
    (f) => f.type === 'project' && f.group !== 'location' && !ATLAS_EXCLUDED_PROJECT_FACETS.has(f.key),
  );
  if (projectFacets.length > 0) {
    const children = grouped(projectFacets, 'project:', query.filters, counts);
    nodes.push({
      kind: 'group',
      id: 'section:projects',
      label: 'Projects',
      topLevel: true,
      open: children.some((c) => c.open),
      children,
    });
  }

  // 5. Tags.
  const tags = facets.filter((f) => f.key.startsWith('tag.'));
  if (tags.length > 0) {
    const children = tags.map((f) => facetNode(f, query.filters, counts));
    nodes.push({
      kind: 'group',
      id: 'group:tags',
      label: 'Tags',
      topLevel: true,
      open: children.some((c) => c.open),
      children,
    });
  }

  return nodes;
}

/**
 * The ids of the nodes that start open. The island reads them once, when the tree first shows
 * (the view a link opens); after that only a node's own disclosure opens or closes it.
 */
export function openAtStart(nodes: TreeNode[]): Set<string> {
  const ids = new Set<string>();
  const walk = (list: TreeNode[]) => {
    for (const n of list) {
      if (n.open) ids.add(n.id);
      if (n.kind === 'type' || n.kind === 'group') walk(n.children);
    }
  };
  walk(nodes);
  return ids;
}


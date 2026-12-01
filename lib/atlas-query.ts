/**
 * Plant Atlas coupled relational query engine (`docs/site.md#atlas`).
 *
 * Pure, client-safe functions over the static `LibraryIndex`, shared by the
 * Atlas island, map layers, and unit tests (P1, P3). Evaluates Projects and
 * Species simultaneously from one query so every filter updates both panels
 * and the map in lockstep.
 */
import {
  canonicalPaletteParams,
  comparePaletteMatch,
  inPalette,
  matchProject,
  paletteSettings,
  resolveReferencePalette,
  type PaletteMatch,
  type ReferencePalette,
} from './palette-match';
import { bboxToArea, parseArea, projectInArea, serializeArea } from './spatial';
import type { IndexFacet, IndexRecord, LibraryIndex } from './types';

export type AtlasMatchMode = 'any' | 'all';

export type ProjectSortId = 'name' | 'size' | 'completed' | 'taxa' | 'matchedQuantity' | 'paletteMatch';
export type SpeciesSortId = 'projects' | 'quantity' | 'name' | 'common' | 'height';

export const DEFAULT_PROJECT_SORT: ProjectSortId = 'name';
export const DEFAULT_SPECIES_SORT: SpeciesSortId = 'projects';

const PROJECT_SORTS = new Set<ProjectSortId>(['name', 'size', 'completed', 'taxa', 'matchedQuantity', 'paletteMatch']);
const SPECIES_SORTS = new Set<SpeciesSortId>(['projects', 'quantity', 'name', 'common', 'height']);
const RESERVED_PARAMS = new Set(['q', 'species', 'match', 'sortProjects', 'sortSpecies', 'view', 'type']);

export interface AtlasQuery {
  /** Free-text search fallback (`q`). */
  q: string;
  /** Explicit selected species keys (`plant/<id>`), repeated as `species=...`. */
  species: string[];
  /** Multi-species match mode (`any` default, or `all`). */
  match: AtlasMatchMode;
  /** Facet filters: `geo.*`, `plant.*`, `project.*`, `tag.*`. OR within a facet, AND across facets. */
  filters: Record<string, string[]>;
  /** Projects panel sort (default `'name'`). */
  sortProjects: ProjectSortId;
  /** Species panel sort (default `'projects'`). */
  sortSpecies: SpeciesSortId;
  /** Passthrough parameters for map camera, overlays, area, palette, halftone, and detail modal. */
  extra: Record<string, string>;
}

export interface AtlasProjectRow {
  record: IndexRecord;
  /** Number of species in `S_base` listed by this project (0 when no plant filter/search is active). */
  matchedSpecies: number;
  /** Sum of quantities for those matched species on this project (0 when no plant filter/search is active). */
  matchedQuantity: number;
  /** The project compared with the reference palette, when a palette filter is active (`lib/palette-match.ts`). */
  palette?: PaletteMatch;
}

export interface AtlasSpeciesRow {
  record: IndexRecord;
  /** Number of matching projects in `Projects` listing this species. */
  projects: number;
  /** Total quantity of this species across `Projects`. */
  quantity: number;
  /** True when `projects === 0` (shown inline beneath used species when plant filters/search are active). */
  unused: boolean;
  /** Whether the species belongs to the reference palette (the `In palette` badge), when a palette filter is active. */
  inPalette?: boolean;
}

export interface AtlasQueryOptions {
  /** Record keys matched by client-side search when `q` is non-empty, or `null`/omitted when no search text. */
  searchHits?: readonly string[] | null;
  /** Extension predicate for further project-level filters; the drawn area (`area`) and reference palette (`palette`) are built in. */
  projectPredicate?: (project: IndexRecord) => boolean;
  /** Score hook for `sortProjects === 'paletteMatch'` when no palette filter is active (an active palette sorts by its own match). */
  projectScore?: (project: IndexRecord) => number | undefined;
}

/** The active reference palette filter and what it resolved to. */
export interface AtlasPaletteResult {
  reference: ReferencePalette;
  /** For `palette=project/<id>`: the reference project, pinned above the Projects panel and never counted among its matches. */
  anchor?: AtlasProjectRow;
}

export interface AtlasResult {
  projects: AtlasProjectRow[];
  species: AtlasSpeciesRow[];
  /** Whether any plant facet, explicit species, plant tag, or plant search hit is active. */
  plantFilterActive: boolean;
  usedSpeciesCount: number;
  unusedSpeciesCount: number;
  /** Present while a reference palette filter (`palette`) is active. */
  palette?: AtlasPaletteResult;
}

export function emptyAtlasQuery(): AtlasQuery {
  return {
    q: '',
    species: [],
    match: 'any',
    filters: {},
    sortProjects: DEFAULT_PROJECT_SORT,
    sortSpecies: DEFAULT_SPECIES_SORT,
    extra: {},
  };
}

/** Valid Atlas filter keys: `geo.<id>`, `plant.<id>`, `project.<id>`, or `tag.<id>`. */
export function isAtlasFilterKey(key: string): boolean {
  return /^(geo|plant|project|tag)\.[A-Za-z0-9-]+$/.test(key);
}

/** Parse a URL query string or `URLSearchParams` into a canonical `AtlasQuery`. */
export function parseAtlasQuery(search: string | URLSearchParams): AtlasQuery {
  const params = typeof search === 'string' ? new URLSearchParams(search) : search;
  const out = emptyAtlasQuery();
  for (const [k, v] of params) {
    if (k === 'q') out.q = v;
    else if (k === 'species') {
      if (v && !out.species.includes(v)) out.species.push(v);
    } else if (k === 'match') {
      out.match = v === 'all' ? 'all' : 'any';
    } else if (k === 'sortProjects') {
      if (PROJECT_SORTS.has(v as ProjectSortId)) out.sortProjects = v as ProjectSortId;
    } else if (k === 'sortSpecies') {
      if (SPECIES_SORTS.has(v as SpeciesSortId)) out.sortSpecies = v as SpeciesSortId;
    } else if (k === 'view' || k === 'type') {
      continue;
    } else if (isAtlasFilterKey(k)) {
      if (!v) continue;
      const list = (out.filters[k] ??= []);
      if (!list.includes(v)) list.push(v);
    } else {
      out.extra[k] = v;
    }
  }
  // Drawn area (`area`): kept canonical, a malformed ring silently dropped. A legacy v1 `bbox`
  // becomes the equivalent rectangle when no `area` is given, and is never kept itself.
  const area = parseArea(out.extra.area);
  const legacy = out.extra.bbox;
  delete out.extra.area;
  delete out.extra.bbox;
  if (area) out.extra.area = serializeArea(area);
  else if (legacy) {
    const fromBbox = bboxToArea(legacy);
    if (fromBbox) out.extra.area = fromBbox;
  }
  canonicalPaletteParams(out.extra);
  return out;
}

/** Serialize an `AtlasQuery` canonically (keys and values sorted, defaults omitted). */
export function serializeAtlasQuery(query: AtlasQuery): string {
  const p = new URLSearchParams();
  if (query.q.trim()) p.set('q', query.q.trim());
  for (const s of [...new Set(query.species)].filter(Boolean).sort()) p.append('species', s);
  if (query.match === 'all') p.set('match', 'all');
  for (const k of Object.keys(query.filters).sort()) {
    const vals = [...new Set(query.filters[k])].filter(Boolean).sort();
    for (const v of vals) p.append(k, v);
  }
  if (query.sortProjects && query.sortProjects !== DEFAULT_PROJECT_SORT) p.set('sortProjects', query.sortProjects);
  if (query.sortSpecies && query.sortSpecies !== DEFAULT_SPECIES_SORT) p.set('sortSpecies', query.sortSpecies);
  for (const k of Object.keys(query.extra).sort()) {
    if (!RESERVED_PARAMS.has(k) && query.extra[k] !== '') p.set(k, query.extra[k]);
  }
  const s = p.toString();
  return s ? `?${s}` : '';
}

/**
 * An Atlas action as a query string (`species=plant%2Fx&geo.state=WA`): what
 * a detail page's facet, region, species, or palette link carries. On a
 * standalone page it is the link's query on `/`; in the detail modal the
 * Atlas reads it from `data-atlas` and merges it into the live query
 * (`mergeAtlasParams`). Pairs keep their order; empty values are dropped.
 */
export function atlasParams(pairs: readonly (readonly [string, string])[]): string {
  const p = new URLSearchParams();
  for (const [k, v] of pairs) if (k && v) p.append(k, v);
  return p.toString();
}

/**
 * Merge an Atlas action into a query: a species joins the selection, a facet
 * value joins its filter (never toggling one already there off), and any
 * other parameter (`palette`) is set. The open modal's `detail` is never
 * carried, so applying an action always lands on the Atlas.
 */
export function mergeAtlasParams(query: AtlasQuery, params: string | URLSearchParams): AtlasQuery {
  const p = typeof params === 'string' ? new URLSearchParams(params) : params;
  let next: AtlasQuery = { ...query, species: [...query.species], filters: { ...query.filters }, extra: { ...query.extra } };
  delete next.extra.detail;
  for (const [k, v] of p) {
    if (!v) continue;
    if (k === 'species') {
      if (!next.species.includes(v)) next = toggleAtlasSpecies(next, v);
    } else if (isAtlasFilterKey(k)) {
      if (!(next.filters[k] ?? []).includes(v)) next = toggleAtlasFilter(next, k, v);
    } else if (!RESERVED_PARAMS.has(k) && k !== 'detail') next.extra[k] = v;
  }
  return next;
}

/** Toggle a value in an Atlas facet filter (`geo.*`, `plant.*`, `project.*`, `tag.*`). */
export function toggleAtlasFilter(query: AtlasQuery, key: string, value: string): AtlasQuery {
  const cur = query.filters[key] ?? [];
  const next = cur.includes(value) ? cur.filter((v) => v !== value) : [...cur, value];
  const filters = { ...query.filters };
  if (next.length) filters[key] = next;
  else delete filters[key];
  return { ...query, filters };
}

/** Toggle an explicit species selection (`species=plant/<id>`). */
export function toggleAtlasSpecies(query: AtlasQuery, speciesKey: string): AtlasQuery {
  const next = query.species.includes(speciesKey)
    ? query.species.filter((s) => s !== speciesKey)
    : [...query.species, speciesKey];
  return { ...query, species: next, match: next.length <= 1 ? 'any' : query.match };
}

/** Clear every filter (and search/species), or one specific filter key (or `'species'`). */
export function clearAtlasFilters(query: AtlasQuery, key?: string): AtlasQuery {
  if (!key) return { ...query, q: '', species: [], match: 'any', filters: {} };
  if (key === 'species') return { ...query, species: [], match: 'any' };
  const filters = { ...query.filters };
  delete filters[key];
  return { ...query, filters };
}

/** Read a record's values for an Atlas filter key, mapping `geo.<id>` to `project.<id>`. */
export function atlasRecordValues(r: IndexRecord, key: string): string[] {
  if (key.startsWith('tag.')) return r.tags[key.slice(4)] ?? [];
  if (key.startsWith('geo.')) return r.facets[`project.${key.slice(4)}`] ?? [];
  return r.facets[key] ?? [];
}

/** Map of `plant/<id>` → quantity on a project (unsourced plain-text names are absent). */
function projectQuantities(project: IndexRecord): Record<string, number> {
  const q = project.card.quantities;
  if (q && typeof q === 'object') return q as Record<string, number>;
  return {};
}

/** Distinct library species keys referenced by a project. */
function projectSpeciesKeys(project: IndexRecord): string[] {
  const q = projectQuantities(project);
  const keys = Object.keys(q);
  if (keys.length) return keys;
  return project.facets['project.usesPlant'] ?? [];
}

/** Keys of the projects among `rows` whose plant lists ref `speciesKey` (the map highlight for a hovered Species row). */
export function projectsListing(rows: readonly AtlasProjectRow[], speciesKey: string): string[] {
  return rows.filter((r) => projectSpeciesKeys(r.record).includes(speciesKey)).map((r) => r.record.key);
}

type FilterEntry = [string, string[]];

function meetsFilters(r: IndexRecord, list: FilterEntry[]): boolean {
  // Fail closed: an entry missing a trait value never matches a filter on it (P2, D6).
  return list.every(([key, wanted]) => {
    const have = atlasRecordValues(r, key);
    return wanted.some((w) => have.includes(w));
  });
}

type TagScope = 'project' | 'plant' | 'both' | 'none';

function classifyTag(
  key: string,
  wanted: string[],
  projects: readonly IndexRecord[],
  plants: readonly IndexRecord[],
): TagScope {
  const tagName = key.slice(4);
  const projectHasKey = projects.some((p) => (p.tags[tagName]?.length ?? 0) > 0);
  const plantHasKey = plants.some((p) => (p.tags[tagName]?.length ?? 0) > 0);
  if (!projectHasKey && !plantHasKey) return 'none';
  if (projectHasKey && !plantHasKey) return 'project';
  if (plantHasKey && !projectHasKey) return 'plant';
  const projectHasVal = projects.some((p) => wanted.some((w) => p.tags[tagName]?.includes(w)));
  const plantHasVal = plants.some((p) => wanted.some((w) => p.tags[tagName]?.includes(w)));
  if (projectHasVal && !plantHasVal) return 'project';
  if (plantHasVal && !projectHasVal) return 'plant';
  if (!projectHasVal && !plantHasVal) return 'none';
  return 'both';
}

function partitionFilters(
  filters: Record<string, string[]>,
  projects: readonly IndexRecord[],
  plants: readonly IndexRecord[],
  except?: string,
) {
  const projectFilters: FilterEntry[] = [];
  const plantFilters: FilterEntry[] = [];
  const dualTagFilters: FilterEntry[] = [];
  let impossible = false;

  for (const [key, wanted] of Object.entries(filters)) {
    if (key === except || wanted.length === 0) continue;
    if (key.startsWith('geo.') || key.startsWith('project.')) {
      projectFilters.push([key, wanted]);
    } else if (key.startsWith('plant.')) {
      plantFilters.push([key, wanted]);
    } else if (key.startsWith('tag.')) {
      const scope = classifyTag(key, wanted, projects, plants);
      if (scope === 'project') projectFilters.push([key, wanted]);
      else if (scope === 'plant') plantFilters.push([key, wanted]);
      else if (scope === 'both') dualTagFilters.push([key, wanted]);
      else impossible = true;
    }
  }
  return { projectFilters, plantFilters, dualTagFilters, impossible };
}

function completedYearOf(r: IndexRecord): number | null {
  const c = r.card.completed;
  if (typeof c !== 'string') return null;
  const m = /^(\d{4})/.exec(c);
  return m ? Number(m[1]) : null;
}

function compareNullableNum(a: number | null | undefined, b: number | null | undefined, desc: boolean): number {
  const am = a === null || a === undefined || !Number.isFinite(a);
  const bm = b === null || b === undefined || !Number.isFinite(b);
  if (am !== bm) return am ? 1 : -1;
  if (am || bm || a === b) return 0;
  return desc ? b - a : a - b;
}

function compareName(a: IndexRecord, b: IndexRecord): number {
  return String(a.sort.name ?? a.name).localeCompare(String(b.sort.name ?? b.name));
}

/**
 * The Projects sort in effect: an active palette filter sorts by palette
 * match unless another sort than the default (name) was chosen, since name
 * is already the match order's last tie-break.
 */
export function effectiveProjectSort(query: AtlasQuery): ProjectSortId {
  return query.sortProjects === DEFAULT_PROJECT_SORT && paletteSettings(query.extra) ? 'paletteMatch' : query.sortProjects;
}

function sortProjectRows(
  rows: AtlasProjectRow[],
  sortId: ProjectSortId,
  projectScore?: (project: IndexRecord) => number | undefined,
): AtlasProjectRow[] {
  return [...rows].sort((a, b) => {
    if (sortId === 'paletteMatch' && a.palette && b.palette) {
      return comparePaletteMatch(
        { match: a.palette, name: String(a.record.sort.name ?? a.record.name) },
        { match: b.palette, name: String(b.record.sort.name ?? b.record.name) },
      );
    }
    let cmp = 0;
    if (sortId === 'size') {
      cmp = compareNullableNum(a.record.card.sizeAcres as number | undefined, b.record.card.sizeAcres as number | undefined, true);
    } else if (sortId === 'completed') {
      cmp = compareNullableNum(completedYearOf(a.record), completedYearOf(b.record), true);
    } else if (sortId === 'taxa') {
      cmp = compareNullableNum(a.record.card.plantCount as number | undefined, b.record.card.plantCount as number | undefined, true);
    } else if (sortId === 'matchedQuantity') {
      cmp = b.matchedQuantity - a.matchedQuantity || b.matchedSpecies - a.matchedSpecies;
    } else if (sortId === 'paletteMatch' && projectScore) {
      cmp = compareNullableNum(projectScore(a.record), projectScore(b.record), true);
    }
    return cmp || compareName(a.record, b.record);
  });
}

function sortSpeciesRows(rows: AtlasSpeciesRow[], sortId: SpeciesSortId): AtlasSpeciesRow[] {
  return [...rows].sort((a, b) => {
    // Used species (projects > 0) always appear above inline 0-project species.
    if (a.unused !== b.unused) return a.unused ? 1 : -1;
    let cmp = 0;
    if (sortId === 'projects') {
      cmp = b.projects - a.projects || b.quantity - a.quantity;
    } else if (sortId === 'quantity') {
      cmp = b.quantity - a.quantity || b.projects - a.projects;
    } else if (sortId === 'common') {
      const ac = (a.record.card.commonName as string | undefined)?.toLowerCase() ?? null;
      const bc = (b.record.card.commonName as string | undefined)?.toLowerCase() ?? null;
      if ((ac === null) !== (bc === null)) cmp = ac === null ? 1 : -1;
      else if (ac !== null && bc !== null) cmp = ac.localeCompare(bc);
    } else if (sortId === 'height') {
      cmp = compareNullableNum(a.record.sort.height as number | null | undefined, b.record.sort.height as number | null | undefined, false);
    }
    return cmp || compareName(a.record, b.record);
  });
}

function projectMatchesPlantSet(
  project: IndexRecord,
  sBaseKeys: ReadonlySet<string>,
  explicitSpecies: readonly string[],
  match: AtlasMatchMode,
): { passes: boolean; matchedSpecies: number; matchedQuantity: number } {
  const quantities = projectQuantities(project);
  const refs = projectSpeciesKeys(project);
  if (explicitSpecies.length > 1 && match === 'all') {
    const refSet = new Set(refs);
    for (const s of explicitSpecies) {
      if (!sBaseKeys.has(s) || !refSet.has(s)) return { passes: false, matchedSpecies: 0, matchedQuantity: 0 };
    }
  }
  let matchedSpecies = 0;
  let matchedQuantity = 0;
  for (const k of refs) {
    if (!sBaseKeys.has(k)) continue;
    matchedSpecies++;
    matchedQuantity += quantities[k] ?? 0;
  }
  return { passes: matchedSpecies > 0, matchedSpecies, matchedQuantity };
}

function evaluateCore(
  allProjects: readonly IndexRecord[],
  allPlants: readonly IndexRecord[],
  query: AtlasQuery,
  options: AtlasQueryOptions,
  exceptFilter?: string,
): {
  projects: AtlasProjectRow[];
  species: AtlasSpeciesRow[];
  plantFilterActive: boolean;
} {
  const { projectFilters, plantFilters, dualTagFilters, impossible } = partitionFilters(
    query.filters,
    allProjects,
    allPlants,
    exceptFilter,
  );

  if (impossible) {
    return { projects: [], species: [], plantFilterActive: false };
  }

  const plantByKey = new Map(allPlants.map((p) => [p.key, p]));
  const projectByKey = new Map(allProjects.map((p) => [p.key, p]));
  // Drawn area (`lib/spatial.ts`): ANDs with `geo.*` and every other project filter.
  const areaRing = parseArea(query.extra.area);

  // 1 & 2. Base projects passing spatial, project, drawn-area, and extension predicates.
  const pBase = allProjects.filter(
    (p) =>
      meetsFilters(p, projectFilters) &&
      (!areaRing || projectInArea(p.card, areaRing)) &&
      (!options.projectPredicate || options.projectPredicate(p)),
  );

  // 3. Base species passing plant facets and explicit `species` selection.
  const explicitSet = query.species.length ? new Set(query.species) : null;
  const sFacetFiltered = allPlants.filter(
    (s) => (!explicitSet || explicitSet.has(s.key)) && meetsFilters(s, plantFilters),
  );

  const hasExplicitOrFacetPlantFilter = plantFilters.length > 0 || query.species.length > 0;

  // Dual tags (present on both plants and projects): narrow by union of direct project tag or plant tag.
  const applyDualTags = (projects: IndexRecord[], speciesPool: IndexRecord[]): { projects: IndexRecord[]; species: IndexRecord[] } => {
    if (!dualTagFilters.length) return { projects, species: speciesPool };
    const taggedSpecies = new Set(speciesPool.filter((s) => meetsFilters(s, dualTagFilters)).map((s) => s.key));
    const passingProjects = projects.filter(
      (p) => meetsFilters(p, dualTagFilters) || projectSpeciesKeys(p).some((k) => taggedSpecies.has(k)),
    );
    return { projects: passingProjects, species: speciesPool };
  };

  // Handle free-text search fallback (`q`).
  const hasSearch = options.searchHits !== undefined && options.searchHits !== null;
  const plantHits = hasSearch ? new Set(options.searchHits!.filter((k) => plantByKey.has(k))) : null;
  const projectHits = hasSearch ? new Set(options.searchHits!.filter((k) => projectByKey.has(k))) : null;

  let finalProjects: AtlasProjectRow[] = [];
  let finalSpeciesKeys: Set<string>;
  let plantFilterActive = hasExplicitOrFacetPlantFilter;

  if (hasSearch && plantHits!.size === 0 && projectHits!.size === 0) {
    // Search matched nothing at all.
    return { projects: [], species: [], plantFilterActive };
  }

  if (hasSearch && plantHits!.size > 0 && projectHits!.size > 0) {
    // `q` matches both species and projects: union of species path and project path.
    plantFilterActive = true;
    const s1 = sFacetFiltered.filter((s) => plantHits!.has(s.key));
    const s1Keys = new Set(s1.map((s) => s.key));
    const sAllKeys = new Set(sFacetFiltered.map((s) => s.key));

    const { projects: pCandidates } = applyDualTags(pBase, sFacetFiltered);
    const projectMap = new Map<string, AtlasProjectRow>();

    // Path 1: projects containing a searched species in S_1.
    for (const p of pCandidates) {
      const m = projectMatchesPlantSet(p, s1Keys, query.species, query.match);
      if (m.passes) projectMap.set(p.key, { record: p, matchedSpecies: m.matchedSpecies, matchedQuantity: m.matchedQuantity });
    }
    // Path 2: projects directly matched by `q` (still respecting any explicit plant facets/species).
    const p2Keys = new Set<string>();
    for (const p of pCandidates) {
      if (!projectHits!.has(p.key)) continue;
      if (hasExplicitOrFacetPlantFilter) {
        const m = projectMatchesPlantSet(p, sAllKeys, query.species, query.match);
        if (m.passes && !projectMap.has(p.key)) {
          projectMap.set(p.key, { record: p, matchedSpecies: m.matchedSpecies, matchedQuantity: m.matchedQuantity });
          p2Keys.add(p.key);
        }
      } else {
        if (!projectMap.has(p.key)) {
          projectMap.set(p.key, { record: p, matchedSpecies: 0, matchedQuantity: 0 });
        }
        p2Keys.add(p.key);
      }
    }

    finalProjects = [...projectMap.values()];
    finalSpeciesKeys = new Set(s1Keys);
    for (const row of finalProjects) {
      if (!p2Keys.has(row.record.key)) continue;
      for (const k of projectSpeciesKeys(row.record)) {
        if (sAllKeys.has(k)) finalSpeciesKeys.add(k);
      }
    }
  } else {
    // Standard path: search matches species only, projects only, or no search is active.
    let pPool = pBase;
    let sPool = sFacetFiltered;

    if (hasSearch && plantHits!.size > 0) {
      plantFilterActive = true;
      sPool = sPool.filter((s) => plantHits!.has(s.key));
    } else if (hasSearch && projectHits!.size > 0) {
      pPool = pPool.filter((p) => projectHits!.has(p.key));
    }

    const dual = applyDualTags(pPool, sPool);
    pPool = dual.projects;
    sPool = dual.species;

    const sBaseKeys = new Set(sPool.map((s) => s.key));

    if (plantFilterActive) {
      for (const p of pPool) {
        const m = projectMatchesPlantSet(p, sBaseKeys, query.species, query.match);
        if (m.passes) {
          finalProjects.push({ record: p, matchedSpecies: m.matchedSpecies, matchedQuantity: m.matchedQuantity });
        }
      }
      finalSpeciesKeys = sBaseKeys;
    } else {
      finalProjects = pPool.map((p) => ({ record: p, matchedSpecies: 0, matchedQuantity: 0 }));
      finalSpeciesKeys = new Set<string>();
      for (const p of pPool) {
        for (const k of projectSpeciesKeys(p)) {
          if (plantByKey.has(k)) finalSpeciesKeys.add(k);
        }
      }
    }
  }

  // Aggregate species usage strictly over `finalProjects`.
  const usage = new Map<string, { projects: number; quantity: number }>();
  for (const row of finalProjects) {
    const quantities = projectQuantities(row.record);
    for (const k of projectSpeciesKeys(row.record)) {
      if (!finalSpeciesKeys.has(k)) continue;
      const cur = usage.get(k);
      const qty = quantities[k] ?? 0;
      if (cur) {
        cur.projects++;
        cur.quantity += qty;
      } else {
        usage.set(k, { projects: 1, quantity: qty });
      }
    }
  }

  const speciesRows: AtlasSpeciesRow[] = [];
  for (const k of finalSpeciesKeys) {
    const rec = plantByKey.get(k);
    if (!rec) continue;
    const u = usage.get(k);
    const projects = u?.projects ?? 0;
    const quantity = u?.quantity ?? 0;
    if (!plantFilterActive && projects === 0) continue;
    speciesRows.push({ record: rec, projects, quantity, unused: projects === 0 });
  }

  return { projects: finalProjects, species: speciesRows, plantFilterActive };
}

/**
 * Evaluate the coupled Plant Atlas query over `index`.
 * Returns sorted Projects and Species rows computed from one pass.
 */
export function queryAtlas(index: LibraryIndex, query: AtlasQuery, options: AtlasQueryOptions = {}): AtlasResult {
  const allProjects = index.records.filter((r) => r.type === 'project');
  const allPlants = index.records.filter((r) => r.type === 'plant');
  const pal = paletteContext(index, allPlants, query, options);
  const { projects, species, plantFilterActive } = evaluateCore(allProjects, allPlants, pal.query, pal.options);

  if (pal.reference) {
    const ref = pal.reference;
    for (const row of projects) row.palette = matchProject(row.record, ref, pal.plantByKey);
    for (const row of species) row.inPalette = inPalette(row.record.key, ref, pal.plantByKey);
  }

  const sortedProjects = sortProjectRows(projects, effectiveProjectSort(query), options.projectScore);
  const sortedSpecies = sortSpeciesRows(species, query.sortSpecies);
  let usedSpeciesCount = 0;
  for (const s of sortedSpecies) if (!s.unused) usedSpeciesCount++;

  const result: AtlasResult = {
    projects: sortedProjects,
    species: sortedSpecies,
    plantFilterActive,
    usedSpeciesCount,
    unusedSpeciesCount: sortedSpecies.length - usedSpeciesCount,
  };
  if (pal.reference) {
    const ref = pal.reference;
    result.palette = { reference: ref };
    if (ref.kind === 'project' && ref.record) {
      // Never hidden: the anchor stays whatever the other filters say.
      result.palette.anchor = {
        record: ref.record,
        matchedSpecies: 0,
        matchedQuantity: 0,
        palette: matchProject(ref.record, ref, pal.plantByKey),
      };
    }
  }
  return result;
}

/**
 * Fold an active reference palette into the query and options `evaluateCore`
 * takes: projects must meet the threshold, a reference project is left out
 * of the matches (it is the anchor), and `palette=custom` consumes the
 * species selection as the palette, so it no longer filters the panels.
 */
function paletteContext(
  index: LibraryIndex,
  allPlants: readonly IndexRecord[],
  query: AtlasQuery,
  options: AtlasQueryOptions,
): { query: AtlasQuery; options: AtlasQueryOptions; reference?: ReferencePalette; plantByKey: ReadonlyMap<string, IndexRecord> } {
  const plantByKey = new Map(allPlants.map((p) => [p.key, p]));
  const settings = paletteSettings(query.extra);
  if (!settings) return { query, options, plantByKey };
  const recordByKey = new Map(index.records.map((r) => [r.key, r]));
  const reference = resolveReferencePalette(settings, recordByKey, plantByKey, query.species);
  const anchorKey = reference.kind === 'project' ? settings.ref : null;
  const base = options.projectPredicate;
  const projectPredicate = (p: IndexRecord) =>
    p.key !== anchorKey && matchProject(p, reference, plantByKey).meets && (!base || base(p));
  const q = settings.ref === 'custom' ? { ...query, species: [], match: 'any' as const } : query;
  return { query: q, options: { ...options, projectPredicate }, reference, plantByKey };
}

/**
 * Dynamic facet counts for the Atlas filter rail:
 * - Spatial (`geo.state`, `geo.ecoregion`) and `project.*` facets report the
 *   count of matching projects checking each value would produce.
 * - `plant.*` facets report the count of used species (`projects > 0`)
 *   checking each value would produce.
 * - `tag.*` facets report used species if plant-only, else matching projects.
 */
export function atlasFacetCounts(
  index: LibraryIndex,
  query: AtlasQuery,
  options: AtlasQueryOptions = {},
): Record<string, Record<string, number>> {
  const allProjects = index.records.filter((r) => r.type === 'project');
  const allPlants = index.records.filter((r) => r.type === 'plant');
  const pal = paletteContext(index, allPlants, query, options);
  query = pal.query;
  options = pal.options;
  const out: Record<string, Record<string, number>> = {};

  // Build the list of Atlas facets to count: geo.state, geo.ecoregion, project.*, plant.*, tag.*.
  const targets: { key: string; kind: 'project' | 'plant' | 'tag'; values: IndexFacet['values'] }[] = [];

  for (const f of index.facets) {
    if (f.key === 'project.state') {
      targets.push({ key: 'geo.state', kind: 'project', values: f.values });
      targets.push({ key: f.key, kind: 'project', values: f.values });
    } else if (f.key === 'project.ecoregion') {
      targets.push({ key: 'geo.ecoregion', kind: 'project', values: f.values });
      targets.push({ key: f.key, kind: 'project', values: f.values });
    } else if (f.key.startsWith('project.') && f.key !== 'project.usesPlant') {
      targets.push({ key: f.key, kind: 'project', values: f.values });
    } else if (f.key.startsWith('plant.') && !f.key.startsWith('plant.usedIn') && f.key !== 'plant.usedOn') {
      targets.push({ key: f.key, kind: 'plant', values: f.values });
    } else if (f.key.startsWith('tag.')) {
      targets.push({ key: f.key, kind: 'tag', values: f.values });
    }
  }

  for (const target of targets) {
    const counts: Record<string, number> = {};
    for (const v of target.values) counts[v.id] = 0;

    const { projects, species } = evaluateCore(allProjects, allPlants, query, options, target.key);

    if (target.kind === 'project') {
      for (const row of projects) {
        for (const v of atlasRecordValues(row.record, target.key)) {
          if (v in counts) counts[v]++;
        }
      }
    } else if (target.kind === 'plant') {
      for (const row of species) {
        if (row.unused) continue;
        for (const v of atlasRecordValues(row.record, target.key)) {
          if (v in counts) counts[v]++;
        }
      }
    } else {
      // Tag facet: if only plants carry this tag key, count used species; otherwise count projects.
      const tagName = target.key.slice(4);
      const projectHasKey = allProjects.some((p) => (p.tags[tagName]?.length ?? 0) > 0);
      const plantHasKey = allPlants.some((p) => (p.tags[tagName]?.length ?? 0) > 0);
      if (plantHasKey && !projectHasKey) {
        for (const row of species) {
          if (row.unused) continue;
          for (const v of atlasRecordValues(row.record, target.key)) {
            if (v in counts) counts[v]++;
          }
        }
      } else {
        for (const row of projects) {
          for (const v of atlasRecordValues(row.record, target.key)) {
            if (v in counts) counts[v]++;
          }
        }
      }
    }

    out[target.key] = counts;
  }

  return out;
}

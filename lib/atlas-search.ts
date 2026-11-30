/**
 * Plant Atlas structured search autocomplete and active filter chips
 * (`docs/site.md#atlas`).
 *
 * Pure, client-safe MiniSearch over the static `LibraryIndex`, shared by the
 * Atlas filter rail and unit/DOM tests (P1, P3, P4).
 */
import MiniSearch from 'minisearch';
import {
  clearAtlasFilters,
  toggleAtlasFilter,
  toggleAtlasSpecies,
  type AtlasQuery,
} from './atlas-query';
import type { IndexFacet, IndexRecord, LibraryIndex } from './types';

export type AutocompleteKind = 'combined' | 'species' | 'project' | 'region' | 'trait' | 'palette';

/** A region or trait value that a combined suggestion adds. */
export type CombinedPart =
  | { kind: 'region'; facetKey: 'geo.state' | 'geo.ecoregion'; value: string; label: string }
  | { kind: 'trait'; facetKey: string; value: string; label: string };

export type AutocompleteSuggestion =
  | { kind: 'combined'; id: string; parts: CombinedPart[]; label: string; sublabel: string; active: boolean }
  | { kind: 'species'; id: string; key: string; label: string; sublabel?: string; active: boolean }
  | { kind: 'project'; id: string; key: string; label: string; sublabel?: string; active: boolean }
  | { kind: 'region'; id: string; facetKey: 'geo.state' | 'geo.ecoregion'; value: string; label: string; sublabel: string; active: boolean }
  | { kind: 'trait'; id: string; facetKey: string; value: string; label: string; sublabel: string; active: boolean }
  | { kind: 'palette'; id: string; key: string; label: string; sublabel?: string; active: boolean };

export interface AutocompleteGroup {
  kind: AutocompleteKind;
  label: string;
  items: AutocompleteSuggestion[];
}

export type AtlasChip =
  | { kind: 'search'; id: string; label: string }
  | { kind: 'species'; id: string; key: string; label: string }
  | { kind: 'filter'; id: string; facetKey: string; value: string; label: string }
  | { kind: 'area'; id: string; label: string }
  | { kind: 'palette'; id: string; label: string };

interface StructuredDoc {
  id: string;
  kind: 'region' | 'trait';
  facetKey: string;
  value: string;
  label: string;
  code: string;
  facetLabel: string;
  sublabel: string;
}

export interface AtlasSearcher {
  records: MiniSearch<IndexRecord>;
  structured: MiniSearch<StructuredDoc>;
  recordByKey: ReadonlyMap<string, IndexRecord>;
  structuredById: ReadonlyMap<string, StructuredDoc>;
}

const GROUP_ORDER: readonly AutocompleteKind[] = ['combined', 'species', 'project', 'region', 'trait', 'palette'];

const GROUP_LABELS: Record<AutocompleteKind, string> = {
  combined: 'Combined filters',
  species: 'Species',
  project: 'Projects',
  region: 'Regions',
  trait: 'Traits & Types',
  palette: 'Standard palettes',
};

/** Project facets that are spatial or redundant cross-filters in Atlas. */
const EXCLUDED_PROJECT_FACETS = new Set([
  'project.state',
  'project.county',
  'project.place',
  'project.ecoregion',
  'project.zone',
  'project.usesPlant',
]);

/** Extra keys cleared by "Clear all" (leaves camera, overlays, map mode, and sorts intact). */
const CLEARABLE_EXTRA_KEYS = ['area', 'palette', 'paletteMin', 'paletteMode', 'paletteCultivars'] as const;

function isAtlasTraitFacet(f: IndexFacet): boolean {
  if (f.key.startsWith('plant.')) {
    return f.group !== 'usedIn' && !f.key.startsWith('plant.usedIn') && f.key !== 'plant.usedOn';
  }
  if (f.key.startsWith('project.')) {
    return f.group !== 'location' && !EXCLUDED_PROJECT_FACETS.has(f.key);
  }
  if (f.key.startsWith('tag.')) return true;
  return false;
}

function buildStructuredDocs(facets: readonly IndexFacet[]): StructuredDoc[] {
  const docs: StructuredDoc[] = [];

  for (const f of facets) {
    if (f.key === 'project.state') {
      for (const v of f.values) {
        docs.push({
          id: `region:geo.state:${v.id}`,
          kind: 'region',
          facetKey: 'geo.state',
          value: v.id,
          label: v.label,
          code: v.id,
          facetLabel: 'State',
          sublabel: 'State',
        });
      }
    } else if (f.key === 'project.ecoregion') {
      for (const v of f.values) {
        docs.push({
          id: `region:geo.ecoregion:${v.id}`,
          kind: 'region',
          facetKey: 'geo.ecoregion',
          value: v.id,
          label: v.label,
          code: v.id,
          facetLabel: 'Ecoregion',
          sublabel: 'Ecoregion',
        });
      }
    } else if (isAtlasTraitFacet(f)) {
      const sublabel = f.type === 'project' ? `Project ${f.label.toLowerCase()}` : f.label;
      for (const v of f.values) {
        docs.push({
          id: `trait:${f.key}:${v.id}`,
          kind: 'trait',
          facetKey: f.key,
          value: v.id,
          label: v.label,
          code: v.id,
          facetLabel: sublabel,
          sublabel,
        });
      }
    }
  }

  return docs;
}

/**
 * Build client-side MiniSearch indexes for Atlas free-text search and structured
 * autocomplete (Species, Projects, Regions, Traits & Types, Standard palettes).
 */
export function buildAtlasSearch(index: LibraryIndex): AtlasSearcher {
  const fields = [...index.searchFields.boosted, ...index.searchFields.fields];
  const records = new MiniSearch<IndexRecord>({
    idField: 'key',
    fields,
    extractField: (doc, field) => (field === 'key' ? doc.key : doc.search[field] ?? ''),
    searchOptions: {
      boost: Object.fromEntries(index.searchFields.boosted.map((f) => [f, 3])),
      prefix: true,
      fuzzy: 0.15,
      combineWith: 'AND',
    },
  });
  records.addAll(index.records);

  const structuredDocs = buildStructuredDocs(index.facets);
  const structured = new MiniSearch<StructuredDoc>({
    idField: 'id',
    fields: ['label', 'code', 'facetLabel'],
    searchOptions: {
      boost: { label: 3, code: 2, facetLabel: 1 },
      prefix: true,
      fuzzy: 0.15,
      combineWith: 'AND',
    },
  });
  structured.addAll(structuredDocs);

  return {
    records,
    structured,
    recordByKey: new Map(index.records.map((r) => [r.key, r])),
    structuredById: new Map(structuredDocs.map((d) => [d.id, d])),
  };
}

/**
 * Free-text search fallback: returns matched record keys for `queryAtlas(..., { searchHits })`,
 * or `null` when `q` is empty.
 */
export function searchAtlasHits(searcher: AtlasSearcher, q: string): string[] | null {
  const term = q.trim();
  if (!term) return null;
  return searcher.records.search(term).map((r) => String(r.id));
}

function speciesLabel(r: IndexRecord): { label: string; sublabel?: string } {
  const common = typeof r.card.commonName === 'string' && r.card.commonName ? r.card.commonName : undefined;
  return common ? { label: common, sublabel: r.name } : { label: r.name };
}

function projectSublabel(r: IndexRecord): string | undefined {
  const place = typeof r.card.place === 'string' && r.card.place ? r.card.place : undefined;
  return place;
}

/**
 * Compute grouped structured autocomplete suggestions for `input`.
 * Groups appear in canonical order (Species, Projects, Regions, Traits & Types, Standard palettes)
 * and empty groups are omitted.
 */
export function suggestAtlas(
  searcher: AtlasSearcher,
  input: string,
  query: AtlasQuery,
  limitPerGroup = 5,
): AutocompleteGroup[] {
  const term = input.trim();
  if (!term || limitPerGroup <= 0) return [];

  const buckets: Record<AutocompleteKind, AutocompleteSuggestion[]> = {
    combined: [],
    species: [],
    project: [],
    region: [],
    trait: [],
    palette: [],
  };

  for (const hit of searcher.records.search(term)) {
    const rec = searcher.recordByKey.get(String(hit.id));
    if (!rec) continue;
    if (rec.type === 'plant' && buckets.species.length < limitPerGroup) {
      const { label, sublabel } = speciesLabel(rec);
      buckets.species.push({
        kind: 'species',
        id: `suggest:${rec.key}`,
        key: rec.key,
        label,
        sublabel,
        active: query.species.includes(rec.key),
      });
    } else if (rec.type === 'project' && buckets.project.length < limitPerGroup) {
      buckets.project.push({
        kind: 'project',
        id: `suggest:${rec.key}`,
        key: rec.key,
        label: rec.name,
        sublabel: projectSublabel(rec),
        active: query.extra.detail === rec.key,
      });
    } else if (rec.type === 'palette' && buckets.palette.length < limitPerGroup) {
      buckets.palette.push({
        kind: 'palette',
        id: `suggest:${rec.key}`,
        key: rec.key,
        label: rec.name,
        sublabel: 'Standard palette',
        active: query.extra.palette === rec.key,
      });
    }
  }

  for (const hit of searcher.structured.search(term)) {
    const doc = searcher.structuredById.get(String(hit.id));
    if (!doc) continue;
    if (doc.kind === 'region' && buckets.region.length < limitPerGroup) {
      buckets.region.push({
        kind: 'region',
        id: `suggest:${doc.id}`,
        facetKey: doc.facetKey as 'geo.state' | 'geo.ecoregion',
        value: doc.value,
        label: doc.label,
        sublabel: doc.sublabel,
        active: (query.filters[doc.facetKey] ?? []).includes(doc.value),
      });
    } else if (doc.kind === 'trait' && buckets.trait.length < limitPerGroup) {
      buckets.trait.push({
        kind: 'trait',
        id: `suggest:${doc.id}`,
        facetKey: doc.facetKey,
        value: doc.value,
        label: doc.label,
        sublabel: doc.sublabel,
        active: (query.filters[doc.facetKey] ?? []).includes(doc.value),
      });
    }
  }

  const combined = combinedSuggestion(searcher, term, query);
  if (combined) buckets.combined.push(combined);

  const lowerTerm = term.toLowerCase();
  const isExact = (item: AutocompleteSuggestion) =>
    item.label.toLowerCase() === lowerTerm ||
    (item.sublabel !== undefined && item.sublabel.toLowerCase() === lowerTerm);

  return GROUP_ORDER
    .filter((kind) => buckets[kind].length > 0)
    .map((kind) => {
      const items = buckets[kind];
      items.sort((a, b) => Number(isExact(b)) - Number(isExact(a)));
      return { kind, label: GROUP_LABELS[kind], items };
    });
}

/** Words that join the parts of a combined query ("grasses in Washington") and name no filter. */
const JOIN_WORDS = new Set(['in', 'of', 'for', 'on', 'at', 'the', 'and', 'with', 'from', 'near', 'used', 'plants', 'plant', 'projects', 'project', 'species', '&']);

/** A word and its plain singular ("grasses" → "grass", "trees" → "tree"), for matching vocabulary labels. */
function wordForms(word: string): string[] {
  const forms = [word];
  if (word.length > 4 && word.endsWith('es')) forms.push(word.slice(0, -2));
  if (word.length > 3 && word.endsWith('s')) forms.push(word.slice(0, -1));
  return forms;
}

/**
 * The region or trait a run of words names: every word starts a word of its label, or is its code.
 * A region wins over a trait of the same name ("Washington" is the State, not *Native to*), since
 * a place in a combined query scopes the projects; otherwise the best-scored match.
 */
function resolveSpan(searcher: AtlasSearcher, words: string[]): StructuredDoc | undefined {
  const tries = new Set([words.join(' '), words.map((w) => wordForms(w).at(-1)!).join(' ')]);
  let best: StructuredDoc | undefined;
  for (const text of tries) {
    for (const hit of searcher.structured.search(text)) {
      const doc = searcher.structuredById.get(String(hit.id));
      if (!doc) continue;
      const labelWords = doc.label.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
      const code = doc.code.toLowerCase();
      const covers = words.every((w) => wordForms(w).some((f) => f === code || labelWords.some((lw) => lw.startsWith(f))));
      if (!covers) continue;
      if (doc.kind === 'region') return doc;
      best ??= doc;
    }
  }
  return best;
}

/**
 * One suggestion that applies several filters typed together, such as
 * "grasses in Washington" (Form: Grass or grasslike, State: Washington).
 * Join words are skipped; every other word must belong to a region or trait
 * value, read left to right taking the longest run of words that names one.
 * Undefined unless at least two distinct values are named.
 */
export function combinedSuggestion(searcher: AtlasSearcher, input: string, query: AtlasQuery): AutocompleteSuggestion | undefined {
  const words = input.toLowerCase().split(/[\s,]+/).filter((w) => w && !JOIN_WORDS.has(w));
  if (words.length < 2) return undefined;
  const parts: CombinedPart[] = [];
  let i = 0;
  while (i < words.length) {
    let found: { doc: StructuredDoc; len: number } | undefined;
    for (let len = Math.min(4, words.length - i); len >= 1 && !found; len--) {
      const doc = resolveSpan(searcher, words.slice(i, i + len));
      if (doc) found = { doc, len };
    }
    if (!found) return undefined;
    const { doc } = found;
    if (!parts.some((p) => p.facetKey === doc.facetKey && p.value === doc.value)) {
      parts.push(
        doc.kind === 'region'
          ? { kind: 'region', facetKey: doc.facetKey as 'geo.state' | 'geo.ecoregion', value: doc.value, label: doc.label }
          : { kind: 'trait', facetKey: doc.facetKey, value: doc.value, label: doc.label },
      );
    }
    i += found.len;
  }
  if (parts.length < 2) return undefined;
  const sublabels = parts.map((p) => searcher.structuredById.get(`${p.kind}:${p.facetKey}:${p.value}`)?.sublabel ?? p.facetKey);
  return {
    kind: 'combined',
    id: `suggest:combined:${parts.map((p) => `${p.facetKey}=${p.value}`).join('&')}`,
    parts,
    label: parts.map((p) => p.label).join(' · '),
    sublabel: sublabels.join(' · '),
    active: parts.every((p) => (query.filters[p.facetKey] ?? []).includes(p.value)),
  };
}

/** Apply a structured autocomplete suggestion to an `AtlasQuery`. */
export function applyAtlasSuggestion(query: AtlasQuery, suggestion: AutocompleteSuggestion): AtlasQuery {
  switch (suggestion.kind) {
    case 'combined':
      // Adds every part not already checked; picking it never unchecks one.
      return suggestion.parts.reduce(
        (q, p) => ((q.filters[p.facetKey] ?? []).includes(p.value) ? q : toggleAtlasFilter(q, p.facetKey, p.value)),
        query,
      );
    case 'species':
      return toggleAtlasSpecies(query, suggestion.key);
    case 'project':
      return { ...query, extra: { ...query.extra, detail: suggestion.key } };
    case 'region':
    case 'trait':
      return toggleAtlasFilter(query, suggestion.facetKey, suggestion.value);
    case 'palette': {
      const extra = { ...query.extra };
      if (extra.palette === suggestion.key) {
        delete extra.palette;
        delete extra.paletteMin;
        delete extra.paletteMode;
        delete extra.paletteCultivars;
      } else {
        extra.palette = suggestion.key;
      }
      return { ...query, extra };
    }
  }
}

function facetForAtlasKey(facets: readonly IndexFacet[], key: string): IndexFacet | undefined {
  if (key.startsWith('geo.')) {
    return facets.find((f) => f.key === `project.${key.slice(4)}`);
  }
  return facets.find((f) => f.key === key);
}

/**
 * Build the ordered list of removable active filter chips for the Filters rail.
 */
export function atlasActiveChips(index: LibraryIndex, query: AtlasQuery): AtlasChip[] {
  const chips: AtlasChip[] = [];
  const byKey = new Map(index.records.map((r) => [r.key, r]));

  const q = query.q.trim();
  if (q) {
    chips.push({ kind: 'search', id: 'chip:q', label: `Search: "${q}"` });
  }

  for (const key of query.species) {
    const rec = byKey.get(key);
    const common = rec && typeof rec.card.commonName === 'string' && rec.card.commonName ? rec.card.commonName : undefined;
    const display = rec ? (common ? `${common} (${rec.name})` : rec.name) : key;
    chips.push({ kind: 'species', id: `chip:species:${key}`, key, label: `Species: ${display}` });
  }

  // Spatial facets first (`geo.*`), then drawn area, then palette, then plant/project/tag facets.
  const filterKeys = Object.keys(query.filters);
  const geoKeys = filterKeys.filter((k) => k.startsWith('geo.'));
  const otherKeys = filterKeys.filter((k) => !k.startsWith('geo.'));

  const pushFacetChips = (keys: string[]) => {
    for (const key of keys) {
      const vals = query.filters[key] ?? [];
      if (!vals.length) continue;
      const facet = facetForAtlasKey(index.facets, key);
      const prefix = key.startsWith('project.')
        ? `Project ${(facet?.label ?? key.slice(8)).toLowerCase()}`
        : facet?.label ?? key;
      for (const v of vals) {
        const valLabel = facet?.values.find((x) => x.id === v)?.label ?? v;
        chips.push({
          kind: 'filter',
          id: `chip:${key}:${v}`,
          facetKey: key,
          value: v,
          label: `${prefix}: ${valLabel}`,
        });
      }
    }
  };

  pushFacetChips(geoKeys);

  if (query.extra.area) {
    chips.push({ kind: 'area', id: 'chip:area', label: 'Area: drawn polygon' });
  }

  if (query.extra.palette) {
    const rec = byKey.get(query.extra.palette);
    const name = rec?.name ?? query.extra.palette;
    const min = query.extra.paletteMin ? ` (≥ ${query.extra.paletteMin}%)` : '';
    chips.push({ kind: 'palette', id: 'chip:palette', label: `Palette: ${name}${min}` });
  }

  pushFacetChips(otherKeys);

  return chips;
}

/** Remove one active filter chip from an `AtlasQuery`. */
export function removeAtlasChip(query: AtlasQuery, chip: AtlasChip): AtlasQuery {
  switch (chip.kind) {
    case 'search':
      return { ...query, q: '' };
    case 'species':
      return toggleAtlasSpecies(query, chip.key);
    case 'filter':
      return toggleAtlasFilter(query, chip.facetKey, chip.value);
    case 'area': {
      const extra = { ...query.extra };
      delete extra.area;
      return { ...query, extra };
    }
    case 'palette': {
      const extra = { ...query.extra };
      delete extra.palette;
      delete extra.paletteMin;
      delete extra.paletteMode;
      delete extra.paletteCultivars;
      return { ...query, extra };
    }
  }
}

/**
 * Clear every active Atlas filter (search, species, facets, drawn area, reference palette)
 * while preserving map camera, overlays, display mode, detail modal, and sorts.
 */
export function clearAllAtlasFilters(query: AtlasQuery): AtlasQuery {
  const cleared = clearAtlasFilters(query);
  const extra = { ...cleared.extra };
  for (const k of CLEARABLE_EXTRA_KEYS) delete extra[k];
  return { ...cleared, extra };
}

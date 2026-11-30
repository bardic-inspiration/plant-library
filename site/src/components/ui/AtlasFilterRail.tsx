/**
 * Plant Atlas Filters rail (`spec/v1.0.0/atlas.md#search-and-filter-building`):
 * composes the structured search/filter-picker combobox, removable active
 * filter chips with Clear all, and the Atlas disclosure-button filter tree
 * (Spatial, Reference palette, Species, Projects, Tags).
 */
import type { ComponentChildren } from 'preact';
import { useMemo } from 'preact/hooks';
import {
  toggleAtlasFilter,
  type AtlasMatchMode,
  type AtlasQuery,
} from '../../../../lib/atlas-query';
import {
  applyAtlasSuggestion,
  clearAllAtlasFilters,
  removeAtlasChip,
  type AtlasSearcher,
  type AutocompleteSuggestion,
} from '../../../../lib/atlas-search';
import { atlasFilterTree } from '../../../../lib/filter-tree';
import type { LibraryIndex } from '../../../../lib/types';
import { AtlasActiveChips } from './AtlasActiveChips';
import { AtlasSearch } from './AtlasSearch';
import { FilterTree } from './FilterTree';
import './atlas-filters.css';

export interface AtlasFilterRailProps {
  index: LibraryIndex;
  searcher: AtlasSearcher;
  query: AtlasQuery;
  counts: Record<string, Record<string, number>>;
  onQueryChange: (next: AtlasQuery, pushHistory?: boolean) => void;
  onSelectProject?: (key: string) => void;
  slots?: Record<string, ComponentChildren>;
  idPrefix?: string;
}

export function AtlasFilterRail({
  index,
  searcher,
  query,
  counts,
  onQueryChange,
  onSelectProject,
  slots,
  idPrefix,
}: AtlasFilterRailProps) {
  const nodes = useMemo(
    () => atlasFilterTree(index.facets, query, counts),
    [index.facets, query, counts],
  );

  function handleSuggestion(suggestion: AutocompleteSuggestion) {
    if (suggestion.kind === 'project' && onSelectProject) {
      onSelectProject(suggestion.key);
      return;
    }
    onQueryChange(applyAtlasSuggestion(query, suggestion), true);
  }

  function handleFreeText(text: string) {
    onQueryChange({ ...query, q: text }, false);
  }

  function handleToggle(key: string, value: string) {
    onQueryChange(toggleAtlasFilter(query, key, value), true);
  }

  function handleMatchMode(mode: AtlasMatchMode) {
    onQueryChange({ ...query, match: mode }, true);
  }

  return (
    <div class="atlas-filter-rail">
      <AtlasSearch
        searcher={searcher}
        query={query}
        onSelect={handleSuggestion}
        onFreeText={handleFreeText}
        idPrefix={idPrefix}
      />
      <AtlasActiveChips
        index={index}
        query={query}
        onRemove={(chip) => onQueryChange(removeAtlasChip(query, chip), true)}
        onClearAll={() => onQueryChange(clearAllAtlasFilters(query), true)}
        onMatchMode={handleMatchMode}
      />
      <FilterTree nodes={nodes} onToggle={handleToggle} slots={slots} />
    </div>
  );
}

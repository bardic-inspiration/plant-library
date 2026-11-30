/**
 * Removable active filter chips for the Plant Atlas Filters rail
 * (`spec/v1.0.0/atlas.md#search-and-filter-building`).
 */
import type { AtlasMatchMode, AtlasQuery } from '../../../../lib/atlas-query';
import { atlasActiveChips, type AtlasChip } from '../../../../lib/atlas-search';
import type { LibraryIndex } from '../../../../lib/types';
import { Icon } from './Icon';

export interface AtlasActiveChipsProps {
  index: LibraryIndex;
  query: AtlasQuery;
  onRemove: (chip: AtlasChip) => void;
  onClearAll: () => void;
  onMatchMode?: (mode: AtlasMatchMode) => void;
}

export function AtlasActiveChips({
  index,
  query,
  onRemove,
  onClearAll,
  onMatchMode,
}: AtlasActiveChipsProps) {
  const chips = atlasActiveChips(index, query);
  if (chips.length === 0) return null;

  return (
    <div class="atlas-active-chips">
      <ul role="list" class="atlas-chip-list" aria-label="Active filters">
        {chips.map((chip) => (
          <li key={chip.id}>
            <button
              type="button"
              class="chip"
              onClick={() => onRemove(chip)}
              aria-label={`Remove filter ${chip.label}`}
            >
              <span>{chip.label}</span>
              <Icon name="close" />
            </button>
          </li>
        ))}
      </ul>
      <div class="atlas-active-actions">
        {query.species.length > 1 && onMatchMode && (
          <div class="atlas-match-toggle" role="group" aria-label="Multi-species match mode">
            <button
              type="button"
              class="atlas-match-btn"
              aria-pressed={query.match === 'any'}
              onClick={() => onMatchMode('any')}
            >
              Match any
            </button>
            <button
              type="button"
              class="atlas-match-btn"
              aria-pressed={query.match === 'all'}
              onClick={() => onMatchMode('all')}
            >
              Match all
            </button>
          </div>
        )}
        <button type="button" class="link-button" onClick={onClearAll}>
          Clear all
        </button>
      </div>
    </div>
  );
}

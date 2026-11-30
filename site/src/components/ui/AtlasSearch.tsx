/**
 * Plant Atlas structured search and filter-picker combobox
 * (`spec/v1.0.0/atlas.md#search-and-filter-building`).
 *
 * Client-side MiniSearch autocomplete grouped by Species, Projects, Regions,
 * Traits & Types, and Standard palettes, with Enter free-text `q=<text>`
 * fallback and full keyboard navigation.
 */
import { useMemo, useRef, useState } from 'preact/hooks';
import type { AtlasQuery } from '../../../../lib/atlas-query';
import {
  suggestAtlas,
  type AtlasSearcher,
  type AutocompleteSuggestion,
} from '../../../../lib/atlas-search';
import { Icon } from './Icon';

export interface AtlasSearchProps {
  searcher: AtlasSearcher;
  query: AtlasQuery;
  onSelect: (suggestion: AutocompleteSuggestion) => void;
  onFreeText: (text: string) => void;
  idPrefix?: string;
}

export function AtlasSearch({
  searcher,
  query,
  onSelect,
  onFreeText,
  idPrefix = 'atlas-search',
}: AtlasSearchProps) {
  const [input, setInput] = useState('');
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const inputRef = useRef<HTMLInputElement>(null);

  const groups = useMemo(
    () => (input.trim() ? suggestAtlas(searcher, input, query) : []),
    [searcher, input, query],
  );

  const flatItems = useMemo(
    () => groups.flatMap((g) => g.items),
    [groups],
  );

  const hasQuery = input.trim().length > 0;
  const dropdownOpen = open && hasQuery;
  const listboxId = `${idPrefix}-listbox`;
  const activeItem = activeIndex >= 0 && activeIndex < flatItems.length ? flatItems[activeIndex] : undefined;
  const optionDomId = (item: AutocompleteSuggestion) =>
    `${idPrefix}-opt-${item.id.replace(/[^A-Za-z0-9_-]/g, '_')}`;

  function pick(item: AutocompleteSuggestion) {
    onSelect(item);
    setInput('');
    setOpen(false);
    setActiveIndex(-1);
  }

  function commitFreeText() {
    const trimmed = input.trim();
    if (!trimmed) return;
    onFreeText(trimmed);
    setInput('');
    setOpen(false);
    setActiveIndex(-1);
  }

  function onKeyDown(e: KeyboardEvent) {
    if (e.key === 'ArrowDown') {
      if (!hasQuery) return;
      e.preventDefault();
      if (!open) {
        setOpen(true);
        setActiveIndex(flatItems.length > 0 ? 0 : -1);
      } else if (flatItems.length > 0) {
        setActiveIndex((i) => (i + 1) % flatItems.length);
      }
    } else if (e.key === 'ArrowUp') {
      if (!dropdownOpen || flatItems.length === 0) return;
      e.preventDefault();
      setActiveIndex((i) => (i <= 0 ? flatItems.length - 1 : i - 1));
    } else if (e.key === 'Home') {
      if (!dropdownOpen || flatItems.length === 0) return;
      e.preventDefault();
      setActiveIndex(0);
    } else if (e.key === 'End') {
      if (!dropdownOpen || flatItems.length === 0) return;
      e.preventDefault();
      setActiveIndex(flatItems.length - 1);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (dropdownOpen && activeItem) {
        pick(activeItem);
      } else {
        commitFreeText();
      }
    } else if (e.key === 'Escape') {
      if (dropdownOpen) {
        e.preventDefault();
        setOpen(false);
        setActiveIndex(-1);
      } else if (input) {
        e.preventDefault();
        setInput('');
      }
    }
  }

  let flatCursor = 0;

  return (
    <div class="atlas-search">
      <label class="visually-hidden" for={`${idPrefix}-input`}>
        Search species, projects, regions, traits, or palettes
      </label>
      <div class="atlas-search-box">
        <Icon name="search" />
        <input
          ref={inputRef}
          id={`${idPrefix}-input`}
          type="text"
          role="combobox"
          autocomplete="off"
          spellcheck={false}
          placeholder="Search or add filter…"
          value={input}
          aria-autocomplete="list"
          aria-expanded={dropdownOpen}
          aria-controls={listboxId}
          aria-activedescendant={dropdownOpen && activeItem ? optionDomId(activeItem) : undefined}
          onInput={(e) => {
            const val = (e.currentTarget as HTMLInputElement).value;
            setInput(val);
            setOpen(val.trim().length > 0);
            setActiveIndex(-1);
          }}
          onFocus={() => {
            if (input.trim()) setOpen(true);
          }}
          onBlur={() => {
            setOpen(false);
            setActiveIndex(-1);
          }}
          onKeyDown={onKeyDown}
        />
        {input && (
          <button
            type="button"
            class="atlas-search-clear"
            aria-label="Clear search input"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              setInput('');
              setOpen(false);
              setActiveIndex(-1);
              inputRef.current?.focus();
            }}
          >
            <Icon name="close" />
          </button>
        )}
      </div>

      {dropdownOpen && (
        <div
          id={listboxId}
          role="listbox"
          class="atlas-search-dropdown"
          aria-label="Search suggestions"
        >
          {groups.map((group) => {
            const headingId = `${idPrefix}-group-${group.kind}`;
            return (
              <div key={group.kind} role="group" aria-labelledby={headingId} class="atlas-search-group">
                <div id={headingId} class="atlas-search-group-label">
                  {group.label}
                </div>
                {group.items.map((item) => {
                  const idx = flatCursor++;
                  const highlighted = idx === activeIndex;
                  return (
                    <div
                      key={item.id}
                      id={optionDomId(item)}
                      role="option"
                      aria-selected={highlighted}
                      data-active={item.active || undefined}
                      class={highlighted ? 'atlas-search-option highlighted' : 'atlas-search-option'}
                      onMouseDown={(e) => {
                        e.preventDefault();
                        pick(item);
                      }}
                      onMouseEnter={() => setActiveIndex(idx)}
                    >
                      <span class="atlas-search-option-label">{item.label}</span>
                      {item.sublabel && (
                        <span class="atlas-search-option-sublabel">{item.sublabel}</span>
                      )}
                      {item.active && (
                        <span class="atlas-search-option-state">Active</span>
                      )}
                    </div>
                  );
                })}
              </div>
            );
          })}
          <button
            type="button"
            class="atlas-search-fallback"
            onMouseDown={(e) => {
              e.preventDefault();
              commitFreeText();
            }}
          >
            Search all text for “{input.trim()}”
          </button>
        </div>
      )}
    </div>
  );
}

// @vitest-environment happy-dom
// DOM tests for AtlasSearch, AtlasActiveChips, and AtlasFilterRail (#98).
import { h, render } from 'preact';
import { useState } from 'preact/hooks';
import { act } from 'preact/test-utils';
import { afterEach, describe, expect, it } from 'vitest';
import {
  atlasFacetCounts,
  parseAtlasQuery,
  type AtlasQuery,
} from '../lib/atlas-query';
import { buildAtlasSearch, searchAtlasHits } from '../lib/atlas-search';
import { buildData } from '../lib/build-data';
import { AtlasFilterRail } from '../site/src/components/ui/AtlasFilterRail';
import { FIXTURES } from './helpers';

const index = buildData({ dataRoot: FIXTURES }).index;
const searcher = buildAtlasSearch(index);

let root: HTMLElement | undefined;
let latestQuery: AtlasQuery | undefined;
let selectedProjects: string[] = [];

afterEach(() => {
  if (!root) return;
  act(() => render(null, root!));
  root.remove();
  root = undefined;
  latestQuery = undefined;
  selectedProjects = [];
});

function Harness({ initial = '' }: { initial?: string }) {
  const [query, setQuery] = useState<AtlasQuery>(() => parseAtlasQuery(initial));
  latestQuery = query;
  const searchHits = searchAtlasHits(searcher, query.q);
  const counts = atlasFacetCounts(index, query, { searchHits });
  return h(AtlasFilterRail, {
    index,
    searcher,
    query,
    counts,
    onQueryChange: (next) => setQuery(next),
    onSelectProject: (key) => selectedProjects.push(key),
  });
}

function mount(initial = '') {
  root = document.body.appendChild(document.createElement('div'));
  act(() => render(h(Harness, { initial }), root!));
}

function inputEl(): HTMLInputElement {
  const el = document.getElementById('atlas-search-input');
  if (!el) throw new Error('missing #atlas-search-input');
  return el as HTMLInputElement;
}

function typeInSearch(value: string) {
  const el = inputEl();
  act(() => {
    el.focus();
    el.value = value;
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

function pressKey(key: string) {
  const el = inputEl();
  act(() => {
    el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
  });
}

describe('AtlasFilterRail DOM interactions', () => {
  it('groups autocomplete suggestions and selects a Species via ArrowDown + Enter', () => {
    mount();
    typeInSearch('vine maple');

    const listbox = document.getElementById('atlas-search-listbox');
    expect(listbox).not.toBeNull();
    const groups = [...listbox!.querySelectorAll('[role="group"]')];
    expect(groups.length).toBeGreaterThan(0);
    expect(groups[0].querySelector('.atlas-search-group-label')?.textContent).toBe('Species');

    // ArrowDown highlights first option and updates aria-activedescendant.
    pressKey('ArrowDown');
    const activeId = inputEl().getAttribute('aria-activedescendant');
    expect(activeId).toBeTruthy();
    expect(document.getElementById(activeId!)?.getAttribute('aria-selected')).toBe('true');

    // Enter selects the species, clears input, closes dropdown, and adds a chip.
    pressKey('Enter');
    expect(latestQuery?.species).toEqual(['plant/acer-circinatum']);
    expect(inputEl().value).toBe('');
    expect(document.getElementById('atlas-search-listbox')).toBeNull();

    const chips = [...document.querySelectorAll('.atlas-chip-list .chip')].map((b) => b.textContent?.trim());
    expect(chips).toHaveLength(1);
    expect(chips[0]).toContain('Acer circinatum');
  });

  it('closes dropdown on Escape and supports ArrowUp wrapping', () => {
    mount();
    typeInSearch('Washington');
    const options = [...document.querySelectorAll('[role="option"]')];
    expect(options.length).toBeGreaterThan(0);

    pressKey('ArrowUp');
    const lastId = options[options.length - 1].id;
    expect(inputEl().getAttribute('aria-activedescendant')).toBe(lastId);

    pressKey('Escape');
    expect(document.getElementById('atlas-search-listbox')).toBeNull();
    expect(inputEl().getAttribute('aria-expanded')).toBe('false');
  });

  it('applies free-text q fallback on Enter without a highlighted suggestion', () => {
    mount();
    typeInSearch('maple');
    pressKey('Enter');

    expect(latestQuery?.q).toBe('maple');
    expect(latestQuery?.species).toEqual([]);
    const chips = [...document.querySelectorAll('.atlas-chip-list .chip')].map((b) => b.textContent?.trim());
    expect(chips).toEqual(['Search: "maple"']);
  });

  it('toggles a Region suggestion and reflects it in both chips and Spatial tree checkbox', () => {
    mount('?geo.state=OR');
    typeInSearch('Washington');
    const waOpt = [...document.querySelectorAll('[role="option"]')].find((el) =>
      el.textContent?.includes('Washington'),
    ) as HTMLElement | undefined;
    expect(waOpt).toBeDefined();

    act(() => {
      waOpt!.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    });

    expect(latestQuery?.filters['geo.state']).toEqual(['OR', 'WA']);
    const waCheckbox = document.getElementById('filter-facet_geo_state-WA') as HTMLInputElement;
    expect(waCheckbox.checked).toBe(true);
  });

  it('invokes onSelectProject when clicking a Project suggestion', () => {
    mount();
    const firstProject = index.records.find((r) => r.type === 'project')!;
    typeInSearch(firstProject.name);
    const opt = [...document.querySelectorAll('[role="option"]')].find((el) =>
      el.textContent?.includes(firstProject.name),
    ) as HTMLElement | undefined;
    expect(opt).toBeDefined();

    act(() => {
      opt!.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    });
    expect(selectedProjects).toEqual([firstProject.key]);
  });

  it('renders Match any / Match all toggle with multiple species, removes individual chips, and Clear all preserves camera', () => {
    mount('?species=plant/acer-circinatum&species=plant/thuja-plicata&geo.state=WA&center=-122.3,47.6&zoom=7');

    const matchButtons = [...document.querySelectorAll('.atlas-match-btn')] as HTMLButtonElement[];
    expect(matchButtons).toHaveLength(2);
    expect(matchButtons[0].getAttribute('aria-pressed')).toBe('true');
    expect(matchButtons[1].getAttribute('aria-pressed')).toBe('false');

    act(() => matchButtons[1].click());
    expect(latestQuery?.match).toBe('all');

    // Remove the State: Washington chip.
    const waChip = [...document.querySelectorAll('.atlas-chip-list .chip')].find((b) =>
      b.textContent?.includes('State: Washington'),
    ) as HTMLButtonElement;
    act(() => waChip.click());
    expect(latestQuery?.filters['geo.state']).toBeUndefined();
    expect(latestQuery?.species).toHaveLength(2);

    // Clear all removes remaining chips while keeping center/zoom.
    const clearBtn = document.querySelector('.atlas-active-actions .link-button') as HTMLButtonElement;
    act(() => clearBtn.click());
    expect(document.querySelector('.atlas-active-chips')).toBeNull();
    expect(latestQuery?.species).toEqual([]);
    expect(latestQuery?.extra.center).toBe('-122.3,47.6');
    expect(latestQuery?.extra.zoom).toBe('7');
  });

  it('keeps filter tree disclosures independent of checking and clearing filters', () => {
    mount();
    const spatialToggle = document.getElementById('filter-section_spatial-toggle') as HTMLButtonElement;
    const stateToggle = document.getElementById('filter-facet_geo_state-toggle') as HTMLButtonElement;
    expect(spatialToggle.getAttribute('aria-expanded')).toBe('false');

    act(() => spatialToggle.click());
    act(() => stateToggle.click());
    expect(spatialToggle.getAttribute('aria-expanded')).toBe('true');
    expect(stateToggle.getAttribute('aria-expanded')).toBe('true');

    // Checking WA and clearing all never collapses open disclosures.
    const waCheck = document.getElementById('filter-facet_geo_state-WA') as HTMLInputElement;
    act(() => waCheck.click());
    expect(latestQuery?.filters['geo.state']).toEqual(['WA']);
    expect(spatialToggle.getAttribute('aria-expanded')).toBe('true');
    expect(stateToggle.getAttribute('aria-expanded')).toBe('true');

    const clearBtn = document.querySelector('.atlas-active-actions .link-button') as HTMLButtonElement;
    act(() => clearBtn.click());
    expect(spatialToggle.getAttribute('aria-expanded')).toBe('true');
    expect(stateToggle.getAttribute('aria-expanded')).toBe('true');
  });
});

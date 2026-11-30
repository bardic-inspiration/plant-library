// @vitest-environment happy-dom
// DOM tests for the Atlas results panels (#99): factual rows, empty state, progressive rendering.
import { h, render, type ComponentChild } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, describe, expect, it } from 'vitest';
import { emptyAtlasQuery, parseAtlasQuery, queryAtlas } from '../lib/atlas-query';
import { buildData } from '../lib/build-data';
import { ProjectsPanel, ROW_SLICE, SpeciesPanel } from '../site/src/components/ui/AtlasResults';
import { FIXTURES } from './helpers';

const index = buildData({ dataRoot: FIXTURES }).index;
let root: HTMLElement | undefined;

afterEach(() => {
  if (!root) return;
  act(() => render(null, root!));
  root.remove();
  root = undefined;
});

function mount(node: ComponentChild) {
  root = document.body.appendChild(document.createElement('div'));
  act(() => render(node, root!));
  return root;
}

const noop = () => {};

function projects(search: string, extra: Partial<Parameters<typeof ProjectsPanel>[0]> = {}) {
  // Search text that matches nothing is a search with no hits.
  const r = queryAtlas(index, parseAtlasQuery(search), search.startsWith('q=') ? { searchHits: [] } : {});
  return mount(
    h(ProjectsPanel, { rows: r.projects, plantFilterActive: r.plantFilterActive, sort: 'name', onSort: noop, split: 'even', onSplit: noop, onHover: noop, onClear: noop, hasFilters: search !== '', ...extra }),
  );
}

describe('Projects panel', () => {
  it('lists every project with its count, type, place, and size', () => {
    const el = projects('');
    const total = index.records.filter((r) => r.type === 'project').length;
    expect(el.querySelector('#atlas-projects-heading')?.textContent).toContain(`(${total})`);
    const rows = el.querySelectorAll('.atlas-row-project');
    expect(rows.length).toBe(total);
    const first = rows[0];
    expect(first.querySelector('.atlas-row-name')?.getAttribute('href')).toMatch(/\/project\//);
    expect(first.querySelector('.atlas-row-type')?.getAttribute('data-project-type')).toBeTruthy();
    expect(first.querySelector('.atlas-row-facts')?.textContent).toMatch(/ ac$/);
    // No matched figure without plant filters.
    expect(first.querySelector('.atlas-row-figure')).toBeNull();
  });

  it('shows matched species and quantity with plant filters, and offers the Matching quantity sort', () => {
    const el = projects('species=plant/acer-circinatum');
    const figure = el.querySelector('.atlas-row-project .atlas-row-figure')?.textContent ?? '';
    expect(figure).toMatch(/^1 matched · \d[\d,]* plants?$/);
    const options = [...el.querySelectorAll('select option')].map((o) => o.textContent);
    expect(options).toContain('Matching quantity');
  });

  it('shows an empty state with Clear filters for zero projects', () => {
    let cleared = false;
    const el = projects('q=zzzzzz', { onClear: () => (cleared = true) });
    expect(el.querySelector('.atlas-empty')?.textContent).toContain('No projects match');
    act(() => (el.querySelector('.atlas-empty-clear') as HTMLButtonElement).click());
    expect(cleared).toBe(true);
  });

  it('renders a slice, then every row on Show all', () => {
    const r = queryAtlas(index, emptyAtlasQuery());
    const many = Array.from({ length: ROW_SLICE + 20 }, (_, i) => ({ ...r.projects[i % r.projects.length], record: { ...r.projects[i % r.projects.length].record, key: `project/x${i}` } }));
    const el = mount(h(ProjectsPanel, { rows: many, plantFilterActive: false, sort: 'name', onSort: noop, split: 'even', onSplit: noop, onHover: noop, onClear: noop, hasFilters: false }));
    expect(el.querySelectorAll('.atlas-row-project').length).toBe(ROW_SLICE);
    act(() => (el.querySelector('.atlas-show-all') as HTMLButtonElement).click());
    expect(el.querySelectorAll('.atlas-row-project').length).toBe(ROW_SLICE + 20);
  });

  it('toggles its expanded height', () => {
    let split = '';
    const el = projects('', { onSplit: (s) => (split = s) });
    act(() => (el.querySelector('.atlas-split-toggle') as HTMLButtonElement).click());
    expect(split).toBe('projects');
  });
});

describe('Species panel', () => {
  it('shows used species first with scoped figures, and unused matches inline beneath them', () => {
    const r = queryAtlas(index, parseAtlasQuery('plant.form=tree'));
    expect(r.unusedSpeciesCount).toBeGreaterThan(0);
    const el = mount(h(SpeciesPanel, { rows: r.species, usedCount: r.usedSpeciesCount, sort: 'projects', onSort: noop, split: 'even', onSplit: noop, onHover: noop }));
    expect(el.querySelector('#atlas-species-heading')?.textContent).toContain(`(${r.usedSpeciesCount})`);
    const rows = [...el.querySelectorAll('.atlas-row-species')];
    const firstUnused = rows.findIndex((x) => x.classList.contains('atlas-row-unused'));
    expect(firstUnused).toBe(r.usedSpeciesCount);
    expect(rows[firstUnused].hasAttribute('data-first-unused')).toBe(true);
    expect(rows[firstUnused].querySelector('.atlas-row-figure')?.textContent).toBe('0 projects · 0 plants');
    expect(rows[0].querySelector('.badge')?.getAttribute('data-form')).toBe('tree');
    expect(rows[0].querySelector('.atlas-row-botanical i')).not.toBeNull();
  });

  it('carries only factual figures in its rows', () => {
    const r = queryAtlas(index, emptyAtlasQuery());
    const el = mount(h(SpeciesPanel, { rows: r.species, usedCount: r.usedSpeciesCount, sort: 'projects', onSort: noop, split: 'even', onSplit: noop, onHover: noop }));
    for (const f of el.querySelectorAll('.atlas-row-figure')) expect(f.textContent).toMatch(/^[\d,]+ projects? · [\d,]+ plants?$/);
  });
});

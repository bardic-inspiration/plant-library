// @vitest-environment happy-dom
// DOM tests for the Reference palette interface (#112): the rail control, the rows' figures and anchor, and the modal comparison.
import { h, render, type ComponentChild } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { effectiveProjectSort, parseAtlasQuery, queryAtlas, type AtlasQuery } from '../lib/atlas-query';
import { buildData } from '../lib/build-data';
import { matchProject, missingFromProject, paletteSettings } from '../lib/palette-match';
import { AtlasPalettePicker } from '../site/src/components/ui/AtlasPalettePicker';
import { ProjectsPanel, SpeciesPanel } from '../site/src/components/ui/AtlasResults';
import { PaletteComparison } from '../site/src/components/ui/PaletteComparison';
import { Schedule } from '../site/src/components/ui/Schedule';
import { FIXTURES } from './helpers';

const index = buildData({ dataRoot: FIXTURES }).index;
const byKey = new Map(index.records.map((r) => [r.key, r]));
const plantByKey = new Map(index.records.filter((r) => r.type === 'plant').map((r) => [r.key, r]));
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

function picker(search: string) {
  const query = parseAtlasQuery(search);
  const onQueryChange = vi.fn<(q: AtlasQuery) => void>();
  const el = mount(h(AtlasPalettePicker, { index, query, reference: queryAtlas(index, query).palette?.reference, onQueryChange }));
  return { el, onQueryChange, last: () => onQueryChange.mock.calls.at(-1)![0] };
}

function choose(select: HTMLSelectElement, value: string) {
  act(() => {
    select.value = value;
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
}

describe('Reference palette control', () => {
  it('lists the saved standards with their species counts, the selected species, and the projects', () => {
    const { el } = picker('');
    const select = el.querySelector<HTMLSelectElement>('#atlas-palette-ref')!;
    const standards = [...select.querySelectorAll('optgroup[label="Saved standards"] option')].map((o) => o.textContent);
    expect(standards.length).toBe(index.records.filter((r) => r.type === 'palette').length);
    for (const s of standards) expect(s).toMatch(/ \(\d+\)$/);
    expect(select.querySelector<HTMLOptionElement>('option[value="custom"]')!.disabled).toBe(true);
    expect(select.querySelectorAll('optgroup[label="A project\'s plant list"] option').length).toBe(index.records.filter((r) => r.type === 'project').length);
    // No mode or threshold until a palette is chosen.
    expect(el.querySelector('#atlas-palette-mode')).toBeNull();
  });

  it('picking a standard sets it at the default threshold; the presets, mode, and cultivars change only their part', () => {
    const p = picker('?zoom=7');
    choose(p.el.querySelector<HTMLSelectElement>('#atlas-palette-ref')!, 'palette/bioswale-bottom');
    expect(p.last().extra).toEqual({ zoom: '7', palette: 'palette/bioswale-bottom', paletteMin: '75' });

    const active = picker('?palette=palette/bioswale-bottom&paletteMin=75');
    const presets = [...active.el.querySelectorAll<HTMLButtonElement>('.atlas-palette-preset')];
    expect(presets.map((b) => b.textContent)).toEqual(['25%', '50%', '75%', '100%']);
    expect(presets[2].getAttribute('aria-pressed')).toBe('true');
    act(() => presets[1].click());
    expect(paletteSettings(active.last().extra)).toMatchObject({ ref: 'palette/bioswale-bottom', min: 50 });
    choose(active.el.querySelector<HTMLSelectElement>('#atlas-palette-mode')!, 'from-qty');
    expect(active.last().extra.paletteMode).toBe('from-qty');
    act(() => active.el.querySelector<HTMLInputElement>('.atlas-palette-cultivars input')!.click());
    expect(active.last().extra.paletteCultivars).toBe('1');
    expect(active.el.querySelector('.atlas-palette-note')?.textContent).toMatch(/species in the library/);
  });

  it('the numeric input commits a clamped threshold on Enter', () => {
    const p = picker('?palette=palette/bioswale-bottom&paletteMin=75');
    const input = p.el.querySelector<HTMLInputElement>('#atlas-palette-min')!;
    act(() => {
      input.value = '140';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    });
    expect(p.last().extra.paletteMin).toBe('100');
  });

  it('None clears the palette and an unknown palette says nothing matches', () => {
    const p = picker('?palette=palette/gone&paletteMin=75');
    expect(p.el.querySelector('.atlas-palette-note')?.textContent).toMatch(/isn't in the library/);
    choose(p.el.querySelector<HTMLSelectElement>('#atlas-palette-ref')!, '');
    expect(p.last().extra).toEqual({});
  });
});

describe('results under a palette', () => {
  it('pins the reference project, reads "Reference + N", and gives each row its figure and bar', () => {
    const query = parseAtlasQuery('?palette=project/bothell-main-street&paletteMin=25');
    const r = queryAtlas(index, query);
    const onSort = vi.fn();
    const el = mount(
      h(ProjectsPanel, { rows: r.projects, plantFilterActive: false, sort: effectiveProjectSort(query), onSort, split: 'even', onSplit: noop, onHover: noop, onClear: noop, hasFilters: true, palette: r.palette }),
    );
    const anchor = el.querySelector('.atlas-rows-anchor .atlas-row-reference')!;
    expect(anchor.getAttribute('data-key')).toBe('project/bothell-main-street');
    expect(anchor.querySelector('.atlas-reference-tag')?.textContent).toBe('Reference');
    expect(anchor.querySelector('.atlas-palette-figure')?.textContent).toBe('100% (4/4 palette species)');
    expect(el.querySelector('.atlas-panel-note')?.textContent).toBe(`Reference + ${r.projects.length} matching project${r.projects.length === 1 ? '' : 's'}`);
    const rows = el.querySelectorAll('.atlas-rows:not(.atlas-rows-anchor) .atlas-row-project');
    expect(rows.length).toBe(r.projects.length);
    for (const row of rows) expect(row.querySelector('.atlas-palette-figure')?.textContent).toMatch(/^\d+% \(\d+\/4 palette species\)$/);
    // Palette match stands in for Name, and choosing it keeps the default sort.
    const sort = el.querySelector<HTMLSelectElement>('.atlas-sort select')!;
    expect([...sort.options].map((o) => o.value)).toEqual(['paletteMatch', 'size', 'completed', 'taxa']);
    expect(sort.value).toBe('paletteMatch');
    choose(sort, 'size');
    choose(sort, 'paletteMatch');
    expect(onSort.mock.calls).toEqual([['size'], ['name']]);
  });

  it('badges the palette species in the Species panel', () => {
    const r = queryAtlas(index, parseAtlasQuery('?palette=custom&species=plant/thuja-plicata&species=plant/polystichum-munitum&paletteMin=100'));
    const el = mount(h(SpeciesPanel, { rows: r.species, usedCount: r.usedSpeciesCount, sort: 'projects', onSort: noop, split: 'even', onSplit: noop, onHover: noop }));
    const badged = [...el.querySelectorAll('.atlas-row-species')].filter((row) => row.querySelector('.atlas-in-palette')?.textContent === 'In palette');
    expect(badged.map((row) => row.getAttribute('data-key')).sort()).toEqual(['plant/polystichum-munitum', 'plant/thuja-plicata']);
  });
});

describe('Project modal comparison', () => {
  it('shows the match and lists the palette species the project lacks, each opening in place', () => {
    const r = queryAtlas(index, parseAtlasQuery('?palette=project/bothell-main-street&paletteMin=1'));
    const ref = r.palette!.reference;
    const project = byKey.get('project/pine-street-trees')!;
    const m = matchProject(project, ref, plantByKey);
    const missing = missingFromProject(project, ref, plantByKey);
    expect(missing.length).toBeGreaterThan(0);
    const el = mount(h(PaletteComparison, { name: 'Bothell Main Street', match: m, mode: 'contains', missing: missing.map((k) => plantByKey.get(k)!) }));
    expect(el.querySelector('.palette-comparison-head')?.textContent).toBe('Compared with Bothell Main Street:');
    expect(el.querySelector('.atlas-palette-figure')?.textContent).toBe(`${Math.round(m.percent!)}% (${m.numerator}/4 palette species)`);
    expect(el.querySelector('.palette-missing summary')?.textContent).toBe(`Missing from project (${missing.length})`);
    expect([...el.querySelectorAll('.palette-missing a[data-detail]')].map((a) => a.getAttribute('data-detail'))).toEqual(missing);
  });

  it('marks the schedule’s palette species with a text badge', () => {
    const lines = [
      { item: { plant: { ref: 'plant/thuja-plicata' }, quantity: 5 }, text: 'Thuja plicata', key: 'plant/thuja-plicata', url: '/plant/thuja-plicata/', plant: { form: 'tree', commonNames: ['Western redcedar'] } },
      { item: { plant: { ref: 'plant/garrya-elliptica' }, quantity: 2 }, text: 'Garrya elliptica', key: 'plant/garrya-elliptica', url: '/plant/garrya-elliptica/', plant: { form: 'tree', commonNames: ['Silktassel'] } },
    ];
    const el = mount(h(Schedule, { lines: lines as never, empty: '', quantity: true, inPalette: (k: string) => k === 'plant/thuja-plicata' }));
    const badges = [...el.querySelectorAll('.schedule-in-palette')];
    expect(badges.map((b) => b.closest('th')?.querySelector('a')?.getAttribute('data-detail'))).toEqual(['plant/thuja-plicata']);
    expect(badges[0].textContent).toBe('In palette');
  });
});

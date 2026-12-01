// @vitest-environment happy-dom
// A3 Halftone legend and cell interaction (#106): the legend's labels, a cell's breakdown, finding the cell under a point, drill-down, and the spec's case.
import { h, render, type ComponentChild } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, describe, expect, it } from 'vitest';
import { parseAtlasQuery, queryAtlas } from '../lib/atlas-query';
import { buildData } from '../lib/build-data';
import {
  binHalftone,
  CELL_LIST_MAX,
  CELL_ZOOM_BELOW,
  cellBreakdown,
  cellDrillDown,
  cellLookup,
  cellSummary,
  hexCenter,
  legendCapNote,
  legendSampleLabels,
  legendSampleLine,
  MONO,
  OTHER,
  pitchMeters,
  TIER_STEP,
  unproject,
  type HalftoneCell,
  type HalftoneProject,
} from '../lib/halftone';
import { atlasHalftoneProjects, projectFacts } from '../lib/map-data';
import { CellPopover, CellTip, HalftoneLegend } from '../site/src/components/ui/HalftoneLegend';
import { FIXTURES } from './helpers';

const index = buildData({ dataRoot: FIXTURES }).index;
const records = new Map(index.records.map((r) => [r.key, r]));
const FORM_INKS = { tree: '--p-green', shrub: '--p-teal', graminoid: '--p-ochre' };
const LABELS: Record<string, string> = { tree: 'Tree', shrub: 'Shrub', graminoid: 'Grass or grasslike', [OTHER]: 'Other' };
const label = (id: string) => LABELS[id] ?? id;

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

/** `n` projects in one spot near Seattle (or spread a little), each listing the plants given. */
function spot(n: number, plants: (i: number) => HalftoneProject['plants'] = () => [], spread = 0): HalftoneProject[] {
  return Array.from({ length: n }, (_, i) => ({ key: `project/p${i}`, lon: -122.33 + spread * i, lat: 47.61, projectType: 'park', plants: plants(i) }));
}

const cellOf = (over: Partial<HalftoneCell>): HalftoneCell => ({ id: '0,0', center: [-122.33, 47.61], projects: [], quantity: 0, value: 0, categories: [], ...over });

describe('the legend', () => {
  it('labels the graduated dots with exact integers, the largest with its unit', () => {
    expect(legendSampleLabels({ encode: 'projects', samples: [{ value: 1, radius: 2.5 }, { value: 4, radius: 5 }, { value: 12, radius: 9 }] })).toEqual(['1', '4', '12 projects']);
    expect(legendSampleLabels({ encode: 'quantity', samples: [{ value: 25, radius: 2.5 }, { value: 250, radius: 5 }, { value: 1400, radius: 9 }] })).toEqual(['25', '250', '1,400 plants']);
    expect(legendSampleLabels({ encode: 'projects', samples: [{ value: 1, radius: 9 }] })).toEqual(['1 project']);
  });

  it('states the sample size, and the cap only when the scale is capped', () => {
    expect(legendSampleLine({ projects: 1 })).toBe('Based on 1 matching project entered');
    expect(legendSampleLine({ projects: 1234 })).toBe('Based on 1,234 matching projects entered');
    expect(legendCapNote({ capped: false, vmax: 400, encode: 'quantity' })).toBeUndefined();
    expect(legendCapNote({ capped: true, vmax: 1400, encode: 'quantity' })).toBe('Cells above 1,400 plants draw at the largest size.');
  });

  it('draws three sample dots, a text label for each category in the field, and the sample-size line', () => {
    const ps = [...spot(1, () => [{ key: 'plant/a', quantity: 10, form: 'tree' }]), ...spot(1, () => [{ key: 'plant/b', quantity: 400, form: 'shrub' }], 3).map((p) => ({ ...p, key: 'project/q', lon: -120 }))];
    const res = binHalftone(ps, { zoom: 6, encode: 'quantity', color: 'form', inks: FORM_INKS });
    const el = mount(h(HalftoneLegend, { legend: res.legend, label, open: true }));
    const scale = [...el.querySelectorAll('.halftone-legend-scale li')].map((li) => li.textContent);
    expect(scale).toEqual(['10', '100', '400 plants']);
    const key = [...el.querySelectorAll('.halftone-legend-key li')];
    expect(key.map((li) => li.textContent)).toEqual(['Tree', 'Shrub']);
    // Each swatch is decorative; the label carries the meaning.
    for (const li of key) expect(li.querySelector('.halftone-swatch')?.getAttribute('aria-hidden')).toBe('true');
    expect(el.textContent).toContain('Based on 2 matching projects entered');
    expect(el.querySelector('details')?.open).toBe(true);
    expect(mount(h(HalftoneLegend, { legend: res.legend, label, open: false })).querySelector('details')?.open).toBe(false);
  });

  it('keys the single ink as every matching project', () => {
    const res = binHalftone(spot(2), { zoom: 6, encode: 'projects', color: 'mono' });
    const el = mount(h(HalftoneLegend, { legend: res.legend, label }));
    expect([...el.querySelectorAll('.halftone-legend-key li')].map((li) => li.textContent)).toEqual(['All matching projects']);
  });
});

describe('a cell’s breakdown', () => {
  it('counts plants by category when the cell lists any (6 projects · 420 Tree · 310 Shrub · 180 Grass)', () => {
    const qty: [string, number][] = [['tree', 420], ['shrub', 310], ['graminoid', 180]];
    const ps = spot(6, (i) => (i < 3 ? [{ key: `plant/${qty[i][0]}`, quantity: qty[i][1], form: qty[i][0] }] : []));
    const cell = binHalftone(ps, { zoom: 6, encode: 'quantity', color: 'form', inks: FORM_INKS }).cells[0];
    expect(cellBreakdown(cell).unit).toBe('plants');
    expect(cellSummary(cell, label)).toBe('6 projects · 420 Tree · 310 Shrub · 180 Grass or grasslike · 0 Other');
  });

  it('counts projects by category when no plants are listed, and reads the single ink as its unit', () => {
    const typed = binHalftone(spot(3), { zoom: 6, encode: 'projects', color: 'projectType', inks: { park: '--p-green' } }).cells[0];
    expect(cellSummary(typed, () => 'Park')).toBe('3 projects · 3 Park');
    const mono = binHalftone(spot(2, () => [{ key: 'plant/a', quantity: 600 }]), { zoom: 6, encode: 'quantity', color: 'mono' }).cells[0];
    expect(cellSummary(mono, label)).toBe('2 projects · 1,200 plants');
    // Counting projects, the single ink only repeats the head count.
    const monoProjects = binHalftone(spot(2), { zoom: 6, encode: 'projects', color: 'mono' }).cells[0];
    expect(cellBreakdown(monoProjects).rows).toEqual([]);
    expect(cellSummary(monoProjects, label)).toBe('2 projects');
  });

  it('draws the hover table: projects, then one row per category with a text label', () => {
    const cell = cellOf({ projects: ['a', 'b'], quantity: 30, categories: [{ id: 'tree', ink: '--p-green', projects: 2, quantity: 20 }, { id: OTHER, ink: '--map-halftone-neutral', projects: 1, quantity: 10 }] });
    const el = mount(h(CellTip, { cell, label }));
    expect(el.querySelector('caption')?.textContent).toBe('2 projects');
    expect([...el.querySelectorAll('tbody tr')].map((tr) => [tr.querySelector('th')?.textContent, tr.querySelector('td')?.textContent])).toEqual([
      ['Tree', '20'],
      ['Other', '10'],
    ]);
  });
});

describe('the cell under a point', () => {
  it('finds a cell anywhere in its hexagon, not only on its dots, and nothing in an empty one', () => {
    const res = binHalftone(spot(2, () => [{ key: 'plant/a', quantity: 1, form: 'tree' }]), { zoom: 6, encode: 'quantity', color: 'form', inks: FORM_INKS });
    const at = cellLookup(res);
    const cell = res.cells[0];
    expect(at(...cell.center)?.id).toBe(cell.id);
    // A third of the way to the edge, between rosette sub-dots.
    const [q, r] = cell.id.split(',').map(Number);
    const pitch = pitchMeters(6);
    const [x, y] = hexCenter(q, r, pitch);
    expect(at(...unproject(x + pitch / 3, y))?.id).toBe(cell.id);
    expect(at(...unproject(x + pitch * 2, y))).toBeUndefined();
    expect(at(Number.NaN, 47)).toBeUndefined();
  });
});

describe('drill-down', () => {
  const locate = (spread: number) => (key: string) => [-122.33 + spread * Number(key.replace(/\D/g, '')), 47.61] as const;

  it('lists a cell’s projects up to the list size, at any zoom', () => {
    const cell = cellOf({ projects: Array.from({ length: CELL_LIST_MAX }, (_, i) => `project/p${i}`) });
    expect(cellDrillDown(cell, locate(0.01), 4)).toEqual({ action: 'list' });
  });

  it('zooms in one tier on a crowded cell spread across places at a low zoom', () => {
    const cell = cellOf({ projects: Array.from({ length: CELL_LIST_MAX + 1 }, (_, i) => `project/p${i}`) });
    expect(cellDrillDown(cell, locate(0.01), 5.3)).toEqual({ action: 'zoom', zoom: 5 + TIER_STEP, center: cell.center });
  });

  it('lists a crowded cell whose projects share one place, or once the zoom is no longer low', () => {
    const cell = cellOf({ projects: Array.from({ length: CELL_LIST_MAX + 4 }, (_, i) => `project/p${i}`) });
    expect(cellDrillDown(cell, locate(0), 4)).toEqual({ action: 'list' });
    expect(cellDrillDown(cell, locate(0.01), CELL_ZOOM_BELOW)).toEqual({ action: 'list' });
  });

  // The spec's case: a cell with 3 projects opens the popover listing all 3, each linking its project.
  it('opens the popover listing all 3 projects of a 3-project cell, each a link to the project', () => {
    const result = queryAtlas(index, parseAtlasQuery(''));
    const res = binHalftone(atlasHalftoneProjects(result), { zoom: 4.5, encode: 'projects', color: 'projectType' });
    const cell = res.cells.find((c) => c.projects.length === 3);
    expect(cell, 'the fixtures put 3 projects in one cell at zoom 4.5').toBeDefined();
    const located = (key: string) => records.get(key)?.card.location as [number, number] | undefined;
    expect(cellDrillDown(cell!, located, res.legend.tierZoom)).toEqual({ action: 'list' });
    const projects = cell!.projects.map((key) => {
      const r = records.get(key)!;
      return { key, name: r.name, url: r.url, facts: projectFacts(r, {}, (id) => id).join(' · ') };
    });
    const el = mount(h(CellPopover, { cell: cell!, label: (id) => id, projects }));
    const links = [...el.querySelectorAll('.halftone-cell-projects a')];
    expect(links.map((a) => a.getAttribute('href'))).toEqual(cell!.projects.map((k) => records.get(k)!.url));
    expect(links).toHaveLength(3);
    expect(el.querySelector('caption')?.textContent).toBe('3 projects');
  });
});

describe('a project’s facts in a map popover', () => {
  it('gives its type and place, size, and matched quantity, each only when known', () => {
    const rec = { card: { projectType: 'park', status: 'proposed', place: 'Portland, OR', sizeAcres: 6.4 } };
    expect(projectFacts(rec, { quantity: 1200 }, (id) => (id === 'park' ? 'Park' : id))).toEqual(['Park (proposed) · Portland, OR', '6.4 acres', 'Matching plants: 1,200']);
    expect(projectFacts({ card: {} }, {}, (id) => id)).toEqual([]);
    expect(projectFacts(undefined, { place: 'Bothell, WA', projectType: 'civic' }, () => 'Civic')).toEqual(['Civic · Bothell, WA']);
  });
});

it('uses the single-ink id the engine draws', () => {
  expect(binHalftone(spot(1), { zoom: 6, encode: 'projects', color: 'mono' }).cells[0].categories[0].id).toBe(MONO);
});

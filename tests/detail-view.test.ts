// @vitest-environment happy-dom
// A4 (#109): the plant and project detail views shared by the standalone pages and the Atlas's modal, and the modal's Atlas actions.
import { h, render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildData } from '../lib/build-data';
import { atlasParams, emptyAtlasQuery, mergeAtlasParams, parseAtlasQuery } from '../lib/atlas-query';
import { atlasHref, detailView, plantView, projectView, type DetailLink } from '../lib/detail-view';
import type { PlantData, ProjectData } from '../lib/types';
import { detailDepth, detailViewUrl } from '../site/src/lib/detail';
import { FIXTURES } from './helpers';

vi.mock('../site/src/islands/MapView', () => ({ default: () => null }));

const data = buildData({ dataRoot: FIXTURES });
const index = data.index;
const records = new Map(index.records.map((r) => [r.key, r]));
const PLANT = 'plant/acer-circinatum';
const plant = data.byKey.get(PLANT)!.entry.data as unknown as PlantData;
// A project in Washington listing the plant.
const PROJECT = index.records.find((r) => r.type === 'project' && r.refs.includes(PLANT) && r.facets['project.state']?.includes('WA'))!.key;

describe('Atlas actions as query strings', () => {
  it('writes pairs in order and drops empty ones', () => {
    expect(atlasParams([['species', PLANT], ['geo.state', 'WA'], ['plant.form', '']])).toBe('species=plant%2Facer-circinatum&geo.state=WA');
    expect(atlasHref('geo.state=WA')).toMatch(/\/\?geo\.state=WA$/);
  });

  it('merges an action into the live query: adds, never toggles off, sets the palette, drops the modal', () => {
    const q = parseAtlasQuery(`?geo.state=WA&species=plant/a&center=-122,47&zoom=6&detail=${PROJECT}`);
    const next = mergeAtlasParams(q, atlasParams([['species', PLANT], ['geo.state', 'WA'], ['geo.state', 'OR'], ['palette', PROJECT]]));
    expect(next.species).toEqual(['plant/a', PLANT]);
    expect(next.filters['geo.state']).toEqual(['WA', 'OR']);
    expect(next.extra).toEqual({ center: '-122,47', zoom: '6', palette: PROJECT });
    // The original is untouched.
    expect(q.filters['geo.state']).toEqual(['WA']);
    expect(q.extra.detail).toBe(PROJECT);
    // Reserved parameters in an action never leak into `extra`.
    expect(mergeAtlasParams(emptyAtlasQuery(), 'detail=plant/x&sortProjects=size').extra).toEqual({});
  });
});

describe('the plant view', () => {
  const view = plantView(PLANT, data);
  const allTraitLinks = view.traits.flatMap((g) => g.rows.flatMap((r) => r.links));

  it('names the plant and leads with the Atlas actions', () => {
    expect(view.name).toContain('Acer circinatum');
    expect(view.actions.map((a) => a.text)).toEqual(['Filter Atlas to this species', 'Print cut sheet', 'Entry as JSON']);
    expect(view.actions[0].atlas).toBe(atlasParams([['species', PLANT]]));
    expect(view.actions[2]).toMatchObject({ href: expect.stringMatching(/data\/plant\/acer-circinatum\.json$/), download: 'acer-circinatum.json' });
    expect(view.contribute.map((a) => a.text)).toEqual(['Add photo', 'Suggest an edit', 'Add field note']);
  });

  it('links every trait value to the Atlas filtered by it, as the modal applies it', () => {
    expect(allTraitLinks.length).toBeGreaterThan(0);
    for (const l of allTraitLinks) {
      expect(l.atlas, l.text).toMatch(/^plant\.[A-Za-z]+=/);
      expect(l.href).toBe(atlasHref(l.atlas!));
    }
    const form = view.traits[0].rows.find((r) => r.trait === 'form')!;
    expect(form.links[0].atlas).toBe(`plant.form=${plant.form}`);
  });

  it('opens each project it is used on and each companion in place, and totals by state in the Atlas', () => {
    const u = view.usedOn!;
    expect(u.rows.length).toBe(records.get(PLANT)!.refBy.filter((k) => k.startsWith('project/')).length);
    for (const r of u.rows) expect(r.project.detail).toMatch(/^project\//);
    expect(u.rows.find((r) => r.project.detail === PROJECT)).toBeDefined();
    const wa = u.byState.find((t) => t.text === 'Washington')!;
    expect(new URLSearchParams(wa.link!.atlas)).toEqual(new URLSearchParams({ species: PLANT, 'geo.state': 'WA' }));
    for (const c of view.companions) expect(c.link.detail).toBe(c.link.href.replace(/^.*\/(plant\/[^/]+)\/$/, '$1'));
    expect(u.sample).toMatch(/^From \d+ projects? in the library/);
  });

  it('is plain JSON, as the build writes it for the modal', () => {
    expect(JSON.parse(JSON.stringify(view))).toEqual(view);
    expect(detailViewUrl(PLANT)).toMatch(/\/data\/plant\/acer-circinatum\.view\.json$/);
    expect(detailView('palette/x', data)).toBeUndefined();
  });
});

describe('the project view', () => {
  const view = projectView(PROJECT, data);
  const d = data.byKey.get(PROJECT)!.entry.data as unknown as ProjectData;
  const fact = (label: string) => view.facts.find((f) => f.label === label);

  it('leads with the Atlas actions and exports', () => {
    expect(view.actions.map((a) => a.text)).toEqual(['Use plant list as reference palette', 'Schedule as CSV', 'Print schedule', 'Entry as JSON']);
    expect(view.actions[0].atlas).toBe(atlasParams([['palette', PROJECT]]));
    expect(view.contribute.map((a) => a.text)).toEqual(['Add photo', 'Suggest an edit']);
  });

  it('links regions under `geo.*` and other facts under `project.*`', () => {
    expect(fact('State')!.links[0]).toMatchObject({ text: 'Washington', atlas: 'geo.state=WA' });
    const type = fact('Type')!.links[0];
    expect(type.atlas).toBe(`project.projectType=${d.projectType}`);
    expect(fact('Size')!.text).toMatch(/acres$/);
    expect(fact('Client')).toBeUndefined();
  });

  it('carries the schedule with each plant opening in place and names the library lacks last', () => {
    const refs = view.schedule.filter((l) => l.key);
    expect(refs.length).toBeGreaterThan(0);
    for (const l of refs) expect(l.plant?.form).toBeDefined();
    for (const l of view.schedule.filter((x) => !x.key)) expect(l.add).toMatch(/contribute\/\?form=add/);
    expect(view.compatPlants.every(([k, p]) => p.detail === k)).toBe(true);
  });
});

describe('the Atlas’s modal actions', () => {
  let root: HTMLElement;

  const response = (body: unknown, ok = true, status = 200) => ({ ok, status, json: async () => body });
  beforeEach(() => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string) => {
        const u = String(input);
        if (u.endsWith('library.json')) return response(index);
        if (u.endsWith('map/style.json')) return response({ metadata: {} });
        const m = /data\/(\w+\/[\w-]+)\.view\.json$/.exec(u);
        const view = m && detailView(m[1], data);
        return view ? response(view) : response(null, false, 404);
      }),
    );
  });
  afterEach(() => {
    act(() => render(null, root));
    root.remove();
    vi.unstubAllGlobals();
  });

  const flush = async () => {
    for (let i = 0; i < 6; i++) await act(async () => new Promise((r) => setTimeout(r, 0)));
  };
  const params = () => new URLSearchParams(location.search);

  async function mountAtlas(search: string) {
    history.replaceState(null, '', `/${search}`);
    const { default: Atlas } = await import('../site/src/islands/Atlas');
    root = document.body.appendChild(document.createElement('div'));
    act(() => render(h(Atlas, {}), root));
    await flush();
    return root;
  }

  async function open(el: HTMLElement, key: string) {
    const type = key.split('/')[0] === 'plant' ? 'species' : 'project';
    act(() => el.querySelector<HTMLAnchorElement>(`.atlas-row-${type}[data-key="${key}"] .atlas-row-name`)!.click());
    await flush();
  }

  const click = async (a: Element | null) => {
    expect(a).not.toBeNull();
    act(() => (a as HTMLAnchorElement).click());
    await flush();
  };
  const link = (el: HTMLElement, pred: (a: HTMLAnchorElement) => boolean) => [...el.querySelectorAll<HTMLAnchorElement>('dialog a')].find(pred) ?? null;

  it('renders the full plant body: actions, used on, traits, sources', async () => {
    const el = await mountAtlas('');
    await open(el, PLANT);
    const d = el.querySelector('dialog')!;
    const headings = [...d.querySelectorAll('.detail-body h3')].map((x) => x.textContent);
    expect(headings).toEqual(expect.arrayContaining(['Used on', 'Often planted with', 'Traits', 'Sources']));
    expect(headings.indexOf('Used on')).toBeLessThan(headings.indexOf('Traits'));
    expect(d.querySelector('.detail-actions a[data-atlas]')?.textContent).toBe('Filter Atlas to this species');
  });

  it('Filter Atlas to this species closes the modal and adds the species, keeping the filters', async () => {
    // Adding to an existing selection is mergeAtlasParams's, tested above.
    const el = await mountAtlas('?geo.state=WA');
    await open(el, PLANT);
    await click(link(el, (a) => a.textContent === 'Filter Atlas to this species'));
    expect(el.querySelector('dialog')).toBeNull();
    expect(params().get('detail')).toBeNull();
    expect(params().getAll('species')).toEqual([PLANT]);
    expect(params().get('geo.state')).toBe('WA');
    expect(detailDepth(history.state)).toBe(0);
    // The action is its own step: Back returns to the Atlas as it was.
    history.back();
    await flush();
    expect(params().getAll('species')).toEqual([]);
    expect(params().get('geo.state')).toBe('WA');
    expect(el.querySelector('dialog')).toBeNull();
  });

  it('a trait value closes the modal and applies that filter', async () => {
    const el = await mountAtlas('');
    await open(el, PLANT);
    await click(link(el, (a) => a.dataset.atlas === `plant.form=${plant.form}`));
    expect(el.querySelector('dialog')).toBeNull();
    expect(params().get('plant.form')).toBe(plant.form);
  });

  it('a project’s State fact adds `geo.state`; Use plant list as reference palette sets `palette`', async () => {
    const el = await mountAtlas('?plant.form=tree');
    await open(el, PROJECT);
    await click(link(el, (a) => a.dataset.atlas === 'geo.state=WA'));
    expect(params().get('geo.state')).toBe('WA');
    expect(params().get('plant.form')).toBe('tree');
    await open(el, PROJECT);
    await click(link(el, (a) => a.textContent === 'Use plant list as reference palette'));
    expect(params().get('palette')).toBe(PROJECT);
    expect(el.querySelector('dialog')).toBeNull();
  });

  it('a schedule species opens in place with a Back link to the project', async () => {
    const el = await mountAtlas('');
    await open(el, PROJECT);
    expect(el.querySelector('dialog .detail-back')).toBeNull();
    await click(el.querySelector(`dialog .schedule a[data-detail="${PLANT}"]`));
    expect(params().get('detail')).toBe(PLANT);
    const back = el.querySelector<HTMLButtonElement>('dialog .detail-back')!;
    expect(back.textContent).toContain(`Back to ${records.get(PROJECT)!.name}`);
    act(() => back.click());
    await flush();
    expect(params().get('detail')).toBe(PROJECT);
    expect(el.querySelector('dialog .detail-back')).toBeNull();
  });

  it('every link in the body either opens in place, acts on the Atlas, or leaves for a page', async () => {
    const el = await mountAtlas('');
    await open(el, PROJECT);
    const links = [...el.querySelectorAll<HTMLAnchorElement>('dialog .detail-body a')];
    expect(links.length).toBeGreaterThan(5);
    for (const a of links) expect(a.getAttribute('href'), a.textContent ?? '').toBeTruthy();
    const kinds = (pred: (l: DetailLink) => boolean) => projectView(PROJECT, data).facts.flatMap((f) => f.links).filter(pred).length;
    expect(kinds((l) => Boolean(l.atlas))).toBeGreaterThan(0);
  });
});

// @vitest-environment happy-dom
// The A4 pilot (#108): the detail modal's dialog lifecycle, its `detail` URL and history, and the on-demand entry loader.
import { h, render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildData } from '../lib/build-data';
import { detailView } from '../lib/detail-view';
import type { Entry } from '../lib/types';
import { DETAIL_STATE, detailDepth, detailViewUrl, entryDataUrl, entryLoader, parseDetail, withDetailDepth, type EntryFetch } from '../site/src/lib/detail';
import { DetailModal } from '../site/src/components/ui/DetailModal';
import { FIXTURES } from './helpers';

// The map is WebGL; the Atlas test only needs its panels and modal.
vi.mock('../site/src/islands/MapView', () => ({ default: () => null }));

const data = buildData({ dataRoot: FIXTURES });
const index = data.index;
const records = new Map(index.records.map((r) => [r.key, r]));
const entries = new Map(data.entries.map((b) => [b.key, b.entry as Entry]));
const PLANT = 'plant/acer-circinatum';
const PROJECT = index.records.find((r) => r.type === 'project' && r.refs.includes(PLANT))!.key;

const response = (body: unknown, ok = true, status = 200) => ({ ok, status, json: async () => body });

/** A fetch over the fixture library's built files; keys in `failing` fail. */
function fakeFetch(failing = new Set<string>()) {
  const calls: string[] = [];
  const fn = vi.fn(async (input: string) => {
    const u = String(input);
    calls.push(u);
    if (u.endsWith('library.json')) return response(index);
    if (u.endsWith('map/style.json')) return response({ metadata: {} });
    const m = /data\/(\w+\/[\w-]+)(\.view)?\.json$/.exec(u);
    if (m && !failing.has(m[1]) && entries.has(m[1])) return response(m[2] ? detailView(m[1], data) : entries.get(m[1]));
    return response(null, false, 404);
  });
  return { fn, calls };
}

const flush = async () => {
  for (let i = 0; i < 6; i++) await act(async () => new Promise((r) => setTimeout(r, 0)));
};

describe('detail helpers', () => {
  it('reads only a plant or project key from `detail`', () => {
    expect(parseDetail('plant/acer-circinatum')).toBe('plant/acer-circinatum');
    expect(parseDetail('project/bellevue-grove-park')).toBe('project/bellevue-grove-park');
    for (const bad of [undefined, '', 'palette/x', 'plant/', 'plant/A', 'plant/a/b', '../plant/a', 'plant/-a']) expect(parseDetail(bad), String(bad)).toBeUndefined();
  });

  it('keeps the modal depth in history state beside anything else', () => {
    expect(detailDepth(null)).toBe(0);
    expect(detailDepth({ [DETAIL_STATE]: 2 })).toBe(2);
    expect(detailDepth({ [DETAIL_STATE]: -1 })).toBe(0);
    expect(withDetailDepth({ other: 1 }, 3)).toEqual({ other: 1, [DETAIL_STATE]: 3 });
    expect(withDetailDepth({ other: 1, [DETAIL_STATE]: 3 }, 0)).toEqual({ other: 1 });
    expect(withDetailDepth('x', 1)).toEqual({ [DETAIL_STATE]: 1 });
  });

  it('fetches an entry once and caches it, and retries a failed load', async () => {
    let fail = true;
    const fetcher = vi.fn<EntryFetch>(async () => (fail ? response(null, false, 500) : response(entries.get(PLANT))));
    const loader = entryLoader(fetcher);
    await expect(loader.load(PLANT)).rejects.toThrow('500');
    expect(loader.peek(PLANT)).toBeUndefined();
    fail = false;
    const [a, b] = await Promise.all([loader.load(PLANT), loader.load(PLANT)]);
    expect(a).toBe(b);
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(fetcher).toHaveBeenLastCalledWith(entryDataUrl(PLANT));
    expect(entryDataUrl(PLANT)).toMatch(/\/data\/plant\/acer-circinatum\.json$/);
    expect(loader.peek(PLANT)).toBe(a);
    await loader.load(PLANT);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
});

describe('the detail modal', () => {
  let root: HTMLElement;
  let opener: HTMLButtonElement;
  beforeEach(() => {
    opener = document.body.appendChild(Object.assign(document.createElement('button'), { textContent: 'Open' }));
    root = document.body.appendChild(document.createElement('div'));
    opener.focus();
  });
  afterEach(() => {
    act(() => render(null, root));
    root.remove();
    opener.remove();
  });

  function mount(key: string, opts: { failing?: Set<string>; onClose?: () => void } = {}) {
    const { fn } = fakeFetch(opts.failing);
    const loader = entryLoader(fn as unknown as EntryFetch);
    const onClose = opts.onClose ?? vi.fn();
    const draw = (k: string) =>
      act(() =>
        render(
          h(DetailModal<Entry>, { detailKey: k, record: records.get(k), loader, onClose, returnFocus: () => opener, children: (e: Entry) => h('p', { class: 'body' }, e.summary) }),
          root,
        ),
      );
    draw(key);
    return { fn, loader, onClose, draw, dialog: () => root.querySelector('dialog')! };
  }

  it('opens as a modal dialog labelled by its heading, with the header from the index before the entry loads', async () => {
    const { dialog } = mount(PLANT);
    const d = dialog();
    expect(d.open).toBe(true);
    expect(d.getAttribute('aria-labelledby')).toBe('detail-modal-title');
    expect(d.querySelector('#detail-modal-title')?.textContent).toContain('Acer circinatum');
    expect(d.querySelector('.detail-skeleton')?.getAttribute('aria-busy')).toBe('true');
    expect(document.activeElement).toBe(d.querySelector('#detail-modal-title'));
    const open = d.querySelector<HTMLAnchorElement>('.detail-open')!;
    expect(open.getAttribute('href')).toBe(records.get(PLANT)!.url);
    expect(open.target).toBe('_blank');
    expect(open.rel).toBe('noopener');
    expect(d.querySelector('.detail-close')?.getAttribute('aria-label')).toBe('Close');
    await flush();
    expect(d.querySelector('.body')?.textContent).toBe(entries.get(PLANT)!.summary);
    expect(d.querySelector('.detail-skeleton')).toBeNull();
  });

  it('shows a project’s name over its place, with its type', () => {
    const { dialog } = mount(PROJECT);
    const r = records.get(PROJECT)!;
    expect(dialog().querySelector('.detail-title-main')?.textContent).toBe(r.name);
    expect(dialog().querySelector('.detail-title-sub')?.textContent).toBe(r.card.place);
    expect(dialog().querySelector('.detail-accent')?.getAttribute('data-project-type')).toBe(r.card.projectType);
  });

  it('asks to close on Escape, on the backdrop, and on Close, but not on a click inside', () => {
    const { dialog, onClose } = mount(PLANT);
    const d = dialog();
    d.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(onClose).toHaveBeenCalledTimes(1);
    d.querySelector('.detail-head')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(onClose).toHaveBeenCalledTimes(1);
    d.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(onClose).toHaveBeenCalledTimes(2);
    d.querySelector<HTMLButtonElement>('.detail-close')!.click();
    expect(onClose).toHaveBeenCalledTimes(3);
    // The dialog's own cancel (Escape with focus outside its content) asks to close too, but the dialog never closes itself; the Atlas unmounts it.
    const cancel = new Event('cancel', { cancelable: true });
    d.dispatchEvent(cancel);
    expect(cancel.defaultPrevented).toBe(true);
    expect(onClose).toHaveBeenCalledTimes(4);
    expect(d.open).toBe(true);
  });

  it('keeps Tab inside and returns focus to its opener when it closes', async () => {
    const { dialog } = mount(PLANT);
    await flush();
    const d = dialog();
    const open = d.querySelector<HTMLElement>('.detail-open')!;
    const close = d.querySelector<HTMLElement>('.detail-close')!;
    close.focus();
    const tab = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    close.dispatchEvent(tab);
    expect(tab.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(open);
    const back = new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true });
    open.dispatchEvent(back);
    expect(document.activeElement).toBe(close);
    // From the heading, Shift+Tab wraps to the end too.
    d.querySelector<HTMLElement>('#detail-modal-title')!.focus();
    d.querySelector('#detail-modal-title')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true }));
    expect(document.activeElement).toBe(close);
    act(() => render(null, root));
    expect(document.activeElement).toBe(opener);
  });

  it('steps to another entry in place: new header, its heading focused, the body back at the top', async () => {
    const { dialog, draw } = mount(PROJECT);
    await flush();
    const body = dialog().querySelector<HTMLElement>('.detail-body')!;
    body.scrollTop = 200;
    draw(PLANT);
    expect(dialog().querySelector('#detail-modal-title')?.textContent).toContain('Acer circinatum');
    expect(document.activeElement).toBe(dialog().querySelector('#detail-modal-title'));
    expect(body.scrollTop).toBe(0);
    await flush();
    expect(dialog().querySelector('.body')?.textContent).toBe(entries.get(PLANT)!.summary);
  });

  it('shows an error with Retry and the standalone page when the entry fails to load', async () => {
    const failing = new Set([PLANT]);
    const { dialog, fn } = mount(PLANT, { failing });
    await flush();
    const err = dialog().querySelector('.detail-error')!;
    expect(err.getAttribute('role')).toBe('alert');
    expect(err.textContent).toContain('404');
    expect(err.querySelector('a')?.getAttribute('href')).toBe(records.get(PLANT)!.url);
    failing.clear();
    act(() => err.querySelector<HTMLButtonElement>('.detail-retry')!.click());
    expect(dialog().querySelector('.detail-skeleton')).not.toBeNull();
    await flush();
    expect(dialog().querySelector('.body')?.textContent).toBe(entries.get(PLANT)!.summary);
    expect(fn.mock.calls.filter(([u]) => String(u).includes('acer-circinatum')).length).toBe(2);
  });
});

describe('the Atlas with the modal', () => {
  let root: HTMLElement;
  let fetchMock: ReturnType<typeof fakeFetch>;

  beforeEach(() => {
    fetchMock = fakeFetch();
    vi.stubGlobal('fetch', fetchMock.fn);
  });
  afterEach(() => {
    act(() => render(null, root));
    root.remove();
    vi.unstubAllGlobals();
  });

  async function mountAtlas(search: string) {
    history.replaceState(null, '', `/${search}`);
    const { default: Atlas } = await import('../site/src/islands/Atlas');
    root = document.body.appendChild(document.createElement('div'));
    act(() => render(h(Atlas, {}), root));
    await flush();
    return root;
  }

  const param = () => new URLSearchParams(location.search).get('detail');
  const back = async () => {
    history.back();
    await flush();
  };

  it('opens a row in the modal with a pushed `detail`, steps inside it, and Back unwinds to the Atlas with focus on the row', async () => {
    const el = await mountAtlas('?geo.state=WA');
    const length = history.length;
    const row = el.querySelector<HTMLAnchorElement>(`.atlas-row-project[data-key="${PROJECT}"] .atlas-row-name`)!;
    expect(row.dataset.detail).toBe(PROJECT);
    row.focus();
    act(() => row.click());
    await flush();
    expect(param()).toBe(PROJECT);
    expect(new URLSearchParams(location.search).get('geo.state')).toBe('WA');
    expect(history.length).toBe(length + 1);
    expect(detailDepth(history.state)).toBe(1);
    expect(el.querySelector('dialog .detail-title-main')?.textContent).toBe(records.get(PROJECT)!.name);
    // The panels stay mounted under the modal.
    expect(el.querySelector('.atlas-panel-projects')).not.toBeNull();

    const plantLink = el.querySelector<HTMLAnchorElement>(`dialog a[data-detail="${PLANT}"]`)!;
    act(() => plantLink.click());
    await flush();
    expect(param()).toBe(PLANT);
    expect(detailDepth(history.state)).toBe(2);
    expect(el.querySelector('dialog #detail-modal-title')?.textContent).toContain('Acer circinatum');

    await back();
    expect(param()).toBe(PROJECT);
    expect(el.querySelector('dialog .detail-title-main')?.textContent).toBe(records.get(PROJECT)!.name);
    await back();
    expect(param()).toBeNull();
    expect(el.querySelector('dialog')).toBeNull();
    expect(new URLSearchParams(location.search).get('geo.state')).toBe('WA');
    expect(document.activeElement).toBe(row);
  });

  it('Close after stepping inside goes back past every modal entry at once', async () => {
    const el = await mountAtlas('');
    const row = el.querySelector<HTMLAnchorElement>(`.atlas-row-species[data-key="${PLANT}"] .atlas-row-name`)!;
    act(() => row.click());
    await flush();
    act(() => el.querySelector<HTMLAnchorElement>(`dialog a[data-detail="${PROJECT}"]`)!.click());
    await flush();
    expect(detailDepth(history.state)).toBe(2);
    act(() => el.querySelector<HTMLButtonElement>('dialog .detail-close')!.click());
    await flush();
    expect(param()).toBeNull();
    expect(el.querySelector('dialog')).toBeNull();
  });

  it('follows the link on a modified click', async () => {
    const el = await mountAtlas('');
    const row = el.querySelector<HTMLAnchorElement>(`.atlas-row-species[data-key="${PLANT}"] .atlas-row-name`)!;
    const click = new MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: true });
    // Stop the browser from navigating; the Atlas must not have claimed the click.
    let claimed: boolean | undefined;
    root.parentElement!.addEventListener('click', (e) => {
      claimed = e.defaultPrevented;
      e.preventDefault();
    }, { once: true });
    act(() => {
      row.dispatchEvent(click);
    });
    await flush();
    expect(claimed).toBe(false);
    expect(param()).toBeNull();
  });

  it('reopens a shared URL with the modal on top of the Atlas entry, so Back reveals the filtered Atlas', async () => {
    const el = await mountAtlas(`?geo.state=WA&detail=${PLANT}`);
    expect(el.querySelector('dialog #detail-modal-title')?.textContent).toContain('Acer circinatum');
    expect(detailDepth(history.state)).toBe(1);
    await back();
    expect(param()).toBeNull();
    expect(new URLSearchParams(location.search).get('geo.state')).toBe('WA');
    expect(el.querySelector('dialog')).toBeNull();
  });

  it('fetches the entry’s detail view only when the modal opens, and once per session', async () => {
    const el = await mountAtlas('');
    const dataCalls = () => fetchMock.calls.filter((u) => u.includes('/data/'));
    expect(dataCalls()).toEqual([]);
    const row = () => el.querySelector<HTMLAnchorElement>(`.atlas-row-species[data-key="${PLANT}"] .atlas-row-name`)!;
    act(() => row().click());
    await flush();
    expect(dataCalls()).toEqual([detailViewUrl(PLANT)]);
    act(() => el.querySelector<HTMLButtonElement>('dialog .detail-close')!.click());
    await flush();
    act(() => row().click());
    await flush();
    expect(el.querySelector('dialog .detail-skeleton')).toBeNull();
    expect(dataCalls()).toEqual([detailViewUrl(PLANT)]);
  });
});


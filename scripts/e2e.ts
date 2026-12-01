/**
 * npm run e2e — Playwright walkthroughs of the Atlas on the built site, at
 * 1280×800 and 360×740 (spec/v1.0.0 UX goals 1 and 4). Build first.
 *
 * - Flagship Task 1, *Projects containing {species}*: search "vine maple"
 *   and pick it.
 * - Flagship Task 2, *Plants of {type} in {place}*: search "grasses in
 *   Washington" and pick the combined suggestion.
 *
 * Each must finish in at most three interactions from a cold load of `/`,
 * counted as the reader's own clicks, taps, and typed entries, with the
 * panel counts and the map's drawn projects equal to what `queryAtlas`
 * gives for the same query (P3). A third check pans and zooms the map and
 * fails if either panel changes, or if anything but `center` and `zoom`
 * changes in the URL.
 *
 * The spatial filters (spec/v1.0.0 A2): picking a state on the map, checking
 * an ecoregion in the Filters rail (which switches its overlay on), drawing a
 * polygon and a rectangle on the map, and making an area from the map frame
 * with the keyboard, each ending on the URL, chips, and counts `queryAtlas`
 * gives; the drawn corners must land where they were clicked, and a reload
 * must draw the same area and results.
 *
 * The Halftone field (spec/v1.0.0 A3): the legend's sample-size line counts
 * the located projects `queryAtlas` gives, and clicking a cell opens its
 * popover listing every project in the cell, each opening its Project
 * modal.
 *
 * The detail modals (spec/v1.0.0 A4): a Project modal from the Projects
 * panel, a species in its schedule opened in place, Back to the project by
 * its breadcrumb, then Escape, must leave the URL, the map camera, and the
 * Projects panel's scroll exactly as they were, with no page load. A Plant
 * modal from the Species panel shows the same traits, sources, and usage
 * figures as its standalone page, which *Open in new tab* links. The Pins
 * popover's *Open details* and a halftone cell's project open modals too.
 * *Filter Atlas to this species*, a trait value, a project's State fact,
 * and *Use plant list as reference palette* each close the modal and change
 * only the parameter they name.
 *
 * Reference palettes (spec/v1.0.0 A5): a saved standard chosen in the
 * Filters rail's Reference palette control, the 50% preset, and *Include
 * cultivars & varieties*; then a project's list as the palette from its
 * modal, pinned on top as `Reference` with *Reference + N matching
 * projects* and drawn on the map as the anchor. Each ends on the URL, chip,
 * counts, and row figures `queryAtlas` gives; a Project modal shows the
 * comparison and its *Missing from project* list; and a pin's popover
 * states its palette match.
 *
 * The migration (spec/v1.0.0 A6): an old `/map/` link with v1 parameters
 * and a hash lands on `/` with its query string and hash kept, and renders
 * the Atlas view its translated query gives; the top bar lists Atlas,
 * Contribute, and About.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium, type Page } from '@playwright/test';
import { loadConfig } from '../lib/config';
import { serve } from '../lib/serve';
import { parseAtlasQuery, queryAtlas, serializeAtlasQuery } from '../lib/atlas-query';
import { matchFigure, paletteChipLabel, paletteSettings } from '../lib/palette-match';
import { parseArea, type LonLat } from '../lib/spatial';
import type { LibraryIndex } from '../lib/types';
import { openCell } from './atlas-cells';

const MAX_INTERACTIONS = 3;
const config = loadConfig();
const dist = join(config.root, 'site', 'dist');
if (!existsSync(dist)) {
  console.error('site/dist is missing. Run `npm run build` first.');
  process.exit(1);
}
const index = JSON.parse(readFileSync(join(dist, 'library.json'), 'utf8')) as LibraryIndex;

/** What the Atlas should show for a query string: project and used-species counts, and located projects drawn (with a reference project's anchor). */
function expected(search: string) {
  const r = queryAtlas(index, parseAtlasQuery(search));
  const anchor = r.palette?.anchor?.record.card.location ? 1 : 0;
  return { projects: r.projects.length, species: r.usedSpeciesCount, drawn: r.projects.filter((p) => p.record.card.location).length + anchor };
}

interface Task {
  name: string;
  /** The search typed, and the suggestion picked. */
  typed: string;
  option: RegExp;
  /** The query the walkthrough should end on (its filter parameters). */
  query: string;
}

const tasks: Task[] = [
  { name: 'Task 1: projects containing {species}', typed: 'vine maple', option: /^Vine maple/, query: 'species=plant/acer-circinatum' },
  { name: 'Task 2: plants of {type} in {place}', typed: 'grasses in Washington', option: /Grass or grasslike · Washington/, query: 'geo.state=WA&plant.form=graminoid' },
];

const viewports = [
  { name: 'desktop', width: 1280, height: 800, mobile: false },
  { name: 'phone', width: 360, height: 740, mobile: true },
];

let failures = 0;
function check(ok: boolean, what: string) {
  if (!ok) failures++;
  console.log(`  ${ok ? 'ok' : 'FAIL'}  ${what}`);
}

/** The panel heading's count: "Projects (16)" → 16. */
async function panelCount(page: Page, id: 'projects' | 'species'): Promise<number> {
  const text = (await page.locator(`#atlas-${id}-heading .atlas-panel-count`).textContent()) ?? '';
  return Number(text.replace(/[^0-9]/g, ''));
}

async function mapReady(page: Page) {
  await page.locator('.map-view[data-projects-rendered]').waitFor({ timeout: 30000 });
}

/** The filter parameters of the page's URL, without the camera, sorted. */
function filterParams(href: string): string {
  const p = new URL(href).searchParams;
  return [...p.entries()].filter(([k]) => k !== 'center' && k !== 'zoom').map(([k, v]) => `${k}=${v}`).sort().join('&');
}

async function walk(page: Page, base: string, task: Task, mobile: boolean) {
  await page.goto(base, { waitUntil: 'networkidle' });
  if (!mobile) await mapReady(page);
  let interactions = 0;
  const act = async (fn: () => Promise<unknown>) => {
    interactions++;
    await fn();
  };
  if (mobile) await act(() => page.getByRole('navigation', { name: 'Atlas screens' }).getByRole('button', { name: /^Filters/ }).click());
  const input = page.getByRole('combobox', { name: /Search species/ });
  await act(() => input.fill(task.typed));
  await act(() => page.getByRole('option', { name: task.option }).first().click());

  const want = expected(task.query);
  // The Atlas writes the URL after it renders the pick; wait for it rather than read it mid-update.
  const wanted = task.query.split('&').sort().join('&');
  await page.waitForURL((u) => filterParams(u.href) === wanted, { timeout: 5000 }).catch(() => {});
  check(interactions <= MAX_INTERACTIONS, `${task.name}: ${interactions} interactions (at most ${MAX_INTERACTIONS})`);
  check(filterParams(page.url()) === task.query.split('&').sort().join('&'), `${task.name}: URL holds ${task.query} (${filterParams(page.url())})`);
  if (mobile) {
    // The Filters screen's bar gives the live counts; the List and Map screens are checked after, as a reader would look.
    const summary = (await page.locator('.atlas-filters-summary').textContent()) ?? '';
    check(summary.startsWith(`${want.projects} project`), `${task.name}: Filters bar reads "${summary}" (${want.projects} projects)`);
    await page.getByRole('navigation', { name: 'Atlas screens' }).getByRole('button', { name: /^Map/ }).click();
    await mapReady(page);
  }
  const drawn = Number(await page.locator('.map-view').getAttribute('data-projects-drawn'));
  check(drawn === want.drawn, `${task.name}: map draws ${drawn} projects (${want.drawn})`);
  if (mobile) await page.getByRole('navigation', { name: 'Atlas screens' }).getByRole('button', { name: /^List/ }).click();
  check((await panelCount(page, 'projects')) === want.projects, `${task.name}: Projects panel counts ${want.projects}`);
  check((await panelCount(page, 'species')) === want.species, `${task.name}: Species panel counts ${want.species}`);
  check(want.projects > 0, `${task.name}: the fixture data has matching projects`);
}

/** Every row's key in both panels, with the counts: what pan and zoom must leave alone. */
async function panels(page: Page): Promise<string> {
  return page.evaluate(() =>
    JSON.stringify(
      ['projects', 'species'].map((id) => ({
        count: document.querySelector(`#atlas-${id}-heading`)?.textContent,
        rows: [...document.querySelectorAll(`.atlas-panel-${id} .atlas-row`)].map((r) => r.getAttribute('data-key')),
      })),
    ),
  );
}

async function panZoom(page: Page, base: string, mobile: boolean) {
  const start = 'geo.state=WA&plant.form=graminoid';
  await page.goto(`${base}?${start}`, { waitUntil: 'networkidle' });
  await mapReady(page);
  const before = await panels(page);
  const canvas = page.locator('.map-canvas canvas');
  const box = (await canvas.boundingBox())!;
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.mouse.move(cx + box.width / 4, cy + box.height / 5, { steps: 8 });
  await page.mouse.up();
  await page.mouse.wheel(0, -600);
  await page.waitForFunction(() => new URL(location.href).searchParams.has('zoom'), undefined, { timeout: 10000 });
  await page.waitForTimeout(800);
  if (mobile) await page.getByRole('navigation', { name: 'Atlas screens' }).getByRole('button', { name: /^List/ }).click();
  const after = await panels(page);
  const url = new URL(page.url());
  check(url.searchParams.has('center') && url.searchParams.has('zoom'), `pan/zoom: URL holds center and zoom (${url.searchParams.get('center')}, ${url.searchParams.get('zoom')})`);
  check(filterParams(page.url()) === start.split('&').sort().join('&'), 'pan/zoom: no filter parameter changed');
  check(before === after, 'pan/zoom: both panels, their rows and counts, are unchanged');
}

/** Where a lon/lat is on the page, for a map at a known center and zoom (Web Mercator, MapLibre's 512-pixel world). */
function screenPoint(box: { x: number; y: number; width: number; height: number }, center: LonLat, zoom: number, [lon, lat]: LonLat): [number, number] {
  const size = 512 * 2 ** zoom;
  const x = (l: number) => ((l + 180) / 360) * size;
  const y = (l: number) => ((1 - Math.log(Math.tan(Math.PI / 4 + (l * Math.PI) / 360)) / Math.PI) / 2) * size;
  return [box.x + box.width / 2 + x(lon) - x(center[0]), box.y + box.height / 2 + y(lat) - y(center[1])];
}

const screens = (page: Page) => page.getByRole('navigation', { name: 'Atlas screens' });

/** The panels' counts and the map's drawn projects against `queryAtlas` for the page's own URL. */
async function matchesQuery(page: Page, what: string, mobile: boolean) {
  const search = new URL(page.url()).search;
  const want = expected(search);
  if (mobile) await screens(page).getByRole('button', { name: /^Map/ }).click();
  await mapReady(page);
  await page.waitForFunction((n) => document.querySelector('.map-view')?.getAttribute('data-projects-drawn') === String(n), want.drawn, { timeout: 5000 }).catch(() => {});
  const drawn = Number(await page.locator('.map-view').getAttribute('data-projects-drawn'));
  check(drawn === want.drawn, `${what}: map draws ${drawn} projects (${want.drawn})`);
  if (mobile) await screens(page).getByRole('button', { name: /^List/ }).click();
  check((await panelCount(page, 'projects')) === want.projects, `${what}: Projects panel counts ${want.projects}`);
  check((await panelCount(page, 'species')) === want.species, `${what}: Species panel counts ${want.species}`);
  if (mobile) await screens(page).getByRole('button', { name: /^Map/ }).click();
}

async function chip(page: Page, label: RegExp, mobile: boolean): Promise<boolean> {
  if (mobile) await screens(page).getByRole('button', { name: /^Filters/ }).click();
  const n = await page.getByRole('list', { name: 'Active filters' }).getByRole('button', { name: label }).count();
  if (mobile) await screens(page).getByRole('button', { name: /^Map/ }).click();
  return n > 0;
}

/** Opens the rail's Spatial section and one of its parts, on the Filters screen on a phone. */
async function openSpatial(page: Page, part: string, mobile: boolean) {
  if (mobile) await screens(page).getByRole('button', { name: /^Filters/ }).click();
  const rail = page.locator('.atlas-filters');
  const spatial = rail.getByRole('button', { name: /^Spatial/ });
  if ((await spatial.getAttribute('aria-expanded')) !== 'true') await spatial.click();
  const sub = rail.getByRole('button', { name: new RegExp(`^${part}`) });
  if ((await sub.getAttribute('aria-expanded')) !== 'true') await sub.click();
}

const WA_INTERIOR: LonLat = [-120.5, 47.4];

async function pickState(page: Page, base: string, mobile: boolean) {
  const zoom = 6;
  await page.goto(`${base}?overlays=states&center=${WA_INTERIOR.join(',')}&zoom=${zoom}`, { waitUntil: 'networkidle' });
  await mapReady(page);
  await page.waitForTimeout(500);
  const box = (await page.locator('.map-canvas canvas').boundingBox())!;
  const [x, y] = screenPoint(box, WA_INTERIOR, zoom, WA_INTERIOR);
  await page.mouse.click(x, y);
  await page.waitForFunction(() => new URL(location.href).searchParams.get('geo.state') === 'WA', undefined, { timeout: 5000 }).catch(() => {});
  check(new URL(page.url()).searchParams.get('geo.state') === 'WA', `pick a state: a click in Washington sets geo.state=WA (${filterParams(page.url())})`);
  check(await chip(page, /State: Washington/, mobile), 'pick a state: a State: Washington chip');
  await matchesQuery(page, 'pick a state', mobile);
}

async function pickEcoregion(page: Page, base: string, mobile: boolean) {
  await page.goto(base, { waitUntil: 'networkidle' });
  if (!mobile) await mapReady(page);
  await openSpatial(page, 'Ecoregion', mobile);
  await page.locator('.atlas-filters').getByRole('checkbox', { name: /^Puget Lowland/ }).check();
  const params = new URL(page.url()).searchParams;
  check(params.get('geo.ecoregion') === '2', `pick an ecoregion: the rail sets geo.ecoregion=2 (${filterParams(page.url())})`);
  if (mobile) await screens(page).getByRole('button', { name: /^Map/ }).click();
  await mapReady(page);
  await page.getByRole('toolbar', { name: 'Map tools' }).getByRole('button', { name: 'Overlays' }).click();
  check(await page.locator('#map-overlays-panel').getByRole('checkbox', { name: /^Ecoregions/ }).isChecked(), 'pick an ecoregion: the Ecoregions overlay switches on to show it');
  await page.getByRole('toolbar', { name: 'Map tools' }).getByRole('button', { name: 'Overlays' }).click();
  await matchesQuery(page, 'pick an ecoregion', mobile);
}

/** A view that frames the corridor clear of the toolbar and the drawing banner: on a phone, between the wrapped toolbar and the banner, which takes the map's lower third. */
const view = (mobile: boolean): { center: LonLat; zoom: number } => (mobile ? { center: [-122.9, 44.3], zoom: 4.5 } : { center: [-122.9, 45.5], zoom: 5.5 });

const CORRIDOR = {
  // A diagonal quadrilateral along the I-5 corridor, Olympia to Eugene.
  corners: [
    [-123.2, 47.1],
    [-122.6, 47.0],
    [-122.7, 44.0],
    [-123.4, 44.1],
  ] as LonLat[],
};

function cornersMatch(area: LonLat[] | undefined, want: LonLat[], tolerance: number): boolean {
  return Boolean(area && area.length === want.length && area.every(([x, y], i) => Math.abs(x - want[i][0]) < tolerance && Math.abs(y - want[i][1]) < tolerance));
}

async function drawPolygon(page: Page, base: string, mobile: boolean) {
  const { corners } = CORRIDOR;
  const { center, zoom } = view(mobile);
  await page.goto(`${base}?center=${center.join(',')}&zoom=${zoom}`, { waitUntil: 'networkidle' });
  await mapReady(page);
  await page.getByRole('toolbar', { name: 'Map tools' }).getByRole('button', { name: 'Draw area' }).click();
  await page.locator('.map-draw-banner').waitFor();
  check(await page.getByText('Click to place corners · Double-click or press Enter to finish · Backspace undoes · Esc cancels').isVisible(), 'draw a polygon: the drawing banner shows');
  const box = (await page.locator('.map-canvas canvas').boundingBox())!;
  const pts = corners.map((c) => screenPoint(box, center, zoom, c));
  // A stray corner, undone with Backspace.
  await page.mouse.click(box.x + 40, box.y + box.height / 2);
  await page.keyboard.press('Backspace');
  for (const [x, y] of pts) {
    await page.mouse.click(x, y);
    await page.waitForTimeout(350);
  }
  // Desktop closes on the first corner (snap); a phone closes with Enter.
  if (mobile) await page.keyboard.press('Enter');
  else await page.mouse.click(pts[0][0] + 3, pts[0][1] + 3);
  await page.waitForFunction(() => new URL(location.href).searchParams.has('area'), undefined, { timeout: 5000 }).catch(() => {});
  const area = parseArea(new URL(page.url()).searchParams.get('area'));
  const tolerance = (360 / (512 * 2 ** zoom)) * 4;
  check(cornersMatch(area, corners, tolerance), `draw a polygon: the area holds the four corners clicked (${new URL(page.url()).searchParams.get('area')})`);
  check(await chip(page, /drawn/i, mobile), 'draw a polygon: a drawn-area chip');
  await matchesQuery(page, 'draw a polygon', mobile);

  // A reload draws the same results.
  const href = page.url();
  await page.goto(href, { waitUntil: 'networkidle' });
  await matchesQuery(page, 'reload a drawn area', mobile);

  // Escape while drawing again keeps the area.
  await page.getByRole('toolbar', { name: 'Map tools' }).getByRole('button', { name: 'Draw area' }).click();
  await page.locator('.map-draw-banner').waitFor();
  await page.mouse.click(pts[1][0], pts[1][1]);
  await page.waitForTimeout(350);
  await page.keyboard.press('Escape');
  check(new URL(page.url()).searchParams.get('area') === new URL(href).searchParams.get('area'), 'draw a polygon: Escape cancels a new drawing and keeps the area');
  await page.getByRole('toolbar', { name: 'Map tools' }).getByRole('button', { name: 'Clear drawn area' }).click();
  check(!new URL(page.url()).searchParams.has('area'), 'draw a polygon: Clear drawn area removes it');
}

async function drawRectangle(page: Page, base: string, mobile: boolean) {
  const { center, zoom } = view(mobile);
  await page.goto(`${base}?center=${center.join(',')}&zoom=${zoom}`, { waitUntil: 'networkidle' });
  await mapReady(page);
  await page.getByRole('toolbar', { name: 'Map tools' }).getByRole('button', { name: 'Draw area' }).click();
  await page.getByRole('group', { name: 'Shape' }).getByRole('button', { name: 'Rectangle' }).click();
  await page.waitForTimeout(200);
  const box = (await page.locator('.map-canvas canvas').boundingBox())!;
  const nw: LonLat = [-123.3, 46.0];
  const se: LonLat = [-122.3, 45.0];
  const [x0, y0] = screenPoint(box, center, zoom, nw);
  const [x1, y1] = screenPoint(box, center, zoom, se);
  await page.mouse.move(x0, y0);
  await page.mouse.down();
  await page.mouse.move(x1, y1, { steps: 8 });
  await page.mouse.up();
  await page.waitForFunction(() => new URL(location.href).searchParams.has('area'), undefined, { timeout: 5000 }).catch(() => {});
  const area = parseArea(new URL(page.url()).searchParams.get('area'));
  const tolerance = (360 / (512 * 2 ** zoom)) * 4;
  check(cornersMatch(area, [[nw[0], se[1]], [se[0], se[1]], [se[0], nw[1]], [nw[0], nw[1]]], tolerance), `draw a rectangle: the area is the box dragged (${new URL(page.url()).searchParams.get('area')})`);
  check(!new URL(page.url()).searchParams.has('center') || new URL(page.url()).searchParams.get('center') === center.join(','), 'draw a rectangle: the drag drew instead of panning');
  await matchesQuery(page, 'draw a rectangle', mobile);
}

async function frameArea(page: Page, base: string, mobile: boolean) {
  const { center, zoom } = view(mobile);
  await page.goto(`${base}?center=${center.join(',')}&zoom=${zoom + 1}`, { waitUntil: 'networkidle' });
  await mapReady(page);
  await openSpatial(page, 'Drawn area', mobile);
  const action = page.locator('.atlas-filters').getByRole('button', { name: 'Use current map frame as drawn area' });
  await action.focus();
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => new URL(location.href).searchParams.has('area'), undefined, { timeout: 5000 }).catch(() => {});
  const value = new URL(page.url()).searchParams.get('area');
  check(parseArea(value)?.length === 4, `frame to area: the keyboard action sets a four-corner area (${value})`);
  await matchesQuery(page, 'frame to area', mobile);
  // Moving the map afterward leaves the area where it was.
  const box = (await page.locator('.map-canvas canvas').boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 80, box.y + box.height / 2 + 40, { steps: 6 });
  await page.mouse.up();
  await page.waitForTimeout(600);
  check(new URL(page.url()).searchParams.get('area') === value, 'frame to area: panning afterward leaves the area unchanged');
}

async function halftoneCell(page: Page, base: string) {
  const search = '?map=halftone&plant.form=shrub&center=-122.4,45.6&zoom=5.5';
  await page.goto(`${base}${search}`, { waitUntil: 'networkidle' });
  await mapReady(page);
  await page.waitForTimeout(500);
  const want = expected(search);
  const legend = page.locator('.halftone-legend');
  if (!(await legend.evaluate((d) => (d as HTMLDetailsElement).open))) await legend.locator('summary').click();
  check(((await legend.textContent()) ?? '').includes(`Based on ${want.drawn} matching projects entered`), `halftone: the legend counts ${want.drawn} matching projects`);
  const target = await openCell(page, index).catch(() => undefined);
  check(target !== undefined, 'halftone: hovering a cell shows its table, and clicking it opens its popover');
  if (!target) return;
  const popover = page.locator('.halftone-cell-popover');
  const links = popover.getByRole('list', { name: 'Projects in this cell' }).getByRole('link');
  const names = (await links.allTextContents()).sort();
  const records = new Map(index.records.map((r) => [r.key, r]));
  const wantNames = target.cell.projects.map((k) => records.get(k)?.name ?? k).sort();
  check(JSON.stringify(names) === JSON.stringify(wantNames), `halftone: the popover lists the cell's ${wantNames.length} projects (${names.join(', ')})`);
  check(((await popover.locator('caption').textContent()) ?? '') === `${wantNames.length} projects`, 'halftone: the popover heads its table with the project count');
  const first = records.get(target.cell.projects.slice().sort((a, b) => (records.get(a)?.name ?? a).localeCompare(records.get(b)?.name ?? b))[0])!;
  await links.first().click();
  await page.locator('dialog.detail-modal .detail-view').waitFor({ timeout: 10000 }).catch(() => {});
  check(new URL(page.url()).searchParams.get('detail') === first.key, `halftone: a project in the popover opens its modal (${first.name})`);
}

const records = new Map(index.records.map((r) => [r.key, r]));

/** Set a marker on the window: if it is gone later, the page loaded again. */
async function mark(page: Page) {
  await page.evaluate(() => ((window as unknown as { atlasMark: number }).atlasMark = 1));
}
async function marked(page: Page): Promise<boolean> {
  return page.evaluate(() => (window as unknown as { atlasMark?: number }).atlasMark === 1);
}
async function modalLoaded(page: Page) {
  await page.locator('dialog.detail-modal .detail-view').waitFor({ timeout: 10000 });
}
const params = (page: Page) => new URL(page.url()).searchParams;
const screenBar = (page: Page) => page.getByRole('navigation', { name: 'Atlas screens' });

async function detailModals(page: Page, base: string, mobile: boolean) {
  const start = '?center=-122.3%2C47.4&geo.state=WA&zoom=6';
  await page.goto(`${base}${start}`, { waitUntil: 'networkidle' });
  if (!mobile) await mapReady(page);
  await mark(page);
  if (mobile) await screenBar(page).getByRole('button', { name: /^List/ }).click();
  const panel = page.locator('.atlas-panel-projects .atlas-panel-body');
  await panel.evaluate((el) => (el.scrollTop = 60));
  const scrollBefore = await panel.evaluate((el) => el.scrollTop);
  const before = page.url();

  // A Project modal from the Projects panel; a species in its schedule in place; Back; Escape.
  const row = page.locator('.atlas-row-project .atlas-row-name').nth(1);
  const projectKey = await row.getAttribute('data-detail');
  await row.click();
  await modalLoaded(page);
  check(params(page).get('detail') === projectKey, `modal: a Projects row opens its Project modal (${projectKey})`);
  const species = page.locator('dialog .schedule a[data-detail]').first();
  await species.scrollIntoViewIfNeeded();
  const plantKey = await species.getAttribute('data-detail');
  await species.click();
  await page.waitForURL((u) => u.searchParams.get('detail') === plantKey, { timeout: 5000 }).catch(() => {});
  await modalLoaded(page);
  check(params(page).get('detail') === plantKey, `modal: a schedule species opens in place (${plantKey})`);
  const back = page.locator('dialog .detail-back');
  check(((await back.textContent()) ?? '').includes(records.get(projectKey!)!.name), 'modal: the breadcrumb names the project');
  await back.click();
  await page.waitForURL((u) => u.searchParams.get('detail') === projectKey, { timeout: 5000 }).catch(() => {});
  check(params(page).get('detail') === projectKey, 'modal: Back returns to the Project modal');
  await back.waitFor({ state: 'detached', timeout: 5000 }).catch(() => {});
  await page.keyboard.press('Escape');
  await page.waitForURL((u) => !u.searchParams.has('detail'), { timeout: 5000 }).catch(() => {});
  check((await page.locator('dialog.detail-modal').count()) === 0, 'modal: Escape closes it');
  check(page.url() === before, `modal: the URL is exactly as before (${page.url()})`);
  check((await panel.evaluate((el) => el.scrollTop)) === scrollBefore, `modal: the Projects panel keeps its scroll (${scrollBefore})`);
  check(await marked(page), 'modal: no page load');

  // A Plant modal from the Species panel matches its standalone page.
  if (mobile) await page.getByRole('group', { name: 'Results list' }).getByRole('button', { name: /^Species/ }).click();
  const plantRow = page.locator('.atlas-row-species .atlas-row-name').first();
  const plant = (await plantRow.getAttribute('data-detail'))!;
  await plantRow.click();
  await modalLoaded(page);
  const open = page.locator('dialog .detail-open');
  check((await open.getAttribute('href')) === records.get(plant)!.url && (await open.getAttribute('target')) === '_blank', `modal: Open in new tab links ${records.get(plant)!.url} in a new tab`);
  const text = (p: Page, sel: string) => p.locator(sel).allTextContents().then((t) => t.join('|').replace(/\s+/g, ' '));
  const standalone = await page.context().newPage();
  await standalone.goto(new URL(records.get(plant)!.url, base).href, { waitUntil: 'domcontentloaded' });
  for (const [what, sel] of [['traits', 'table.traits'], ['sources', '.sources'], ['usage figures', '.used-totals']] as const) {
    const a = await text(page, `dialog ${sel}`);
    check(a === (await text(standalone, sel)), `modal: ${what} match the standalone page`);
  }
  await standalone.close();

  // Filter Atlas to this species: closes, adds the species, keeps the state.
  await page.locator('dialog .detail-actions a', { hasText: 'Filter Atlas to this species' }).click();
  // The close lands on the Atlas first, then the action is pushed.
  await page.waitForURL((u) => u.searchParams.getAll('species').includes(plant), { timeout: 5000 }).catch(() => {});
  check(params(page).getAll('species').includes(plant) && params(page).get('geo.state') === 'WA', 'modal: Filter Atlas to this species adds the species and keeps the filters');
  check((await page.locator('dialog.detail-modal').count()) === 0 && (await marked(page)), 'modal: the action closes the modal without a page load');

  // A trait value applies its filter.
  await page.goto(`${base}${start}&detail=${plant}`, { waitUntil: 'networkidle' });
  await modalLoaded(page);
  const trait = page.locator('dialog table.traits a[data-atlas]').first();
  const action = new URLSearchParams((await trait.getAttribute('data-atlas'))!);
  const [[tk, tv]] = [...action.entries()];
  await trait.scrollIntoViewIfNeeded();
  await trait.click();
  await page.waitForURL((u) => u.searchParams.getAll(tk).includes(tv), { timeout: 5000 }).catch(() => {});
  check(params(page).getAll(tk).includes(tv), `modal: a trait value applies ${tk}=${tv}`);

  // A project's State fact and its reference palette action.
  const oregon = index.records.find((r) => r.type === 'project' && r.facets['project.state']?.includes('OR'))!;
  await page.goto(`${base}?plant.form=tree&detail=${oregon.key}`, { waitUntil: 'networkidle' });
  await mark(page);
  await modalLoaded(page);
  await page.locator('dialog table.facts a[data-atlas="geo.state=OR"]').click();
  await page.waitForURL((u) => u.searchParams.get('geo.state') === 'OR', { timeout: 5000 }).catch(() => {});
  check(params(page).get('geo.state') === 'OR' && params(page).get('plant.form') === 'tree' && (await marked(page)), 'modal: State: Oregon adds geo.state=OR without a page load');
  await page.goto(`${base}?detail=${oregon.key}`, { waitUntil: 'networkidle' });
  await modalLoaded(page);
  await page.locator('dialog .detail-actions a', { hasText: 'Use plant list as reference palette' }).click();
  await page.waitForURL((u) => u.searchParams.has('palette'), { timeout: 5000 }).catch(() => {});
  check(params(page).get('palette') === oregon.key, 'modal: Use plant list as reference palette sets palette=project/<id>');

  // The Pins popover's Open details: a located project alone at the map's center, zoomed past clustering.
  const located = index.records.find((r) => r.type === 'project' && Array.isArray(r.card.location))!;
  const [lon, lat] = located.card.location as [number, number];
  await page.goto(`${base}?center=${lon}%2C${lat}&zoom=14`, { waitUntil: 'networkidle' });
  if (mobile) await screenBar(page).getByRole('button', { name: /^Map/ }).click();
  await mapReady(page);
  await page.waitForTimeout(800);
  const box = (await page.locator('.map-canvas canvas').boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  const details = page.locator('.maplibregl-popup a', { hasText: 'Open details' });
  await details.waitFor({ timeout: 5000 }).catch(() => {});
  if (await details.count()) {
    const key = await details.getAttribute('data-detail');
    await details.click();
    await modalLoaded(page).catch(() => {});
    check(params(page).get('detail') === key && Boolean(key), `modal: the Pins popover's Open details opens its modal (${key})`);
  } else check(false, "modal: a pin's popover opened at the map's center");
}

/** The rows' palette figures against `queryAtlas`: each matching row's percentage and fraction, in order. */
async function paletteRows(page: Page, what: string, mobile: boolean) {
  const search = new URL(page.url()).search;
  const r = queryAtlas(index, parseAtlasQuery(search));
  const mode = r.palette!.reference.settings.mode;
  if (mobile) await screenBar(page).getByRole('button', { name: /^List/ }).click();
  const want = r.projects.slice(0, 5).map((p) => {
    const f = matchFigure(p.palette!, mode);
    return `${p.record.key} ${f.percent} (${f.fraction})`;
  });
  const rows = page.locator('.atlas-rows:not(.atlas-rows-anchor) .atlas-row-project');
  const got: string[] = [];
  for (let i = 0; i < Math.min(5, await rows.count()); i++) {
    const row = rows.nth(i);
    got.push(`${await row.getAttribute('data-key')} ${((await row.locator('.atlas-palette-figure').textContent()) ?? '').trim()}`);
  }
  check(got.join('|') === want.join('|'), `${what}: rows show the palette match in palette order (${got[0] ?? 'none'})`);
  if (mobile) await screenBar(page).getByRole('button', { name: /^Map/ }).click();
}

async function referencePalettes(page: Page, base: string, mobile: boolean) {
  await page.goto(base, { waitUntil: 'networkidle' });
  if (!mobile) await mapReady(page);
  await mark(page);
  if (mobile) await screenBar(page).getByRole('button', { name: /^Filters/ }).click();
  const rail = page.locator('.atlas-filters');
  await rail.getByRole('button', { name: /^Reference palette/ }).click();
  const standard = index.records.filter((r) => r.type === 'palette').sort((a, b) => a.name.localeCompare(b.name))[0];
  await rail.getByLabel('Reference palette', { exact: true }).selectOption(standard.key);
  await page.waitForURL((u) => u.searchParams.get('palette') === standard.key, { timeout: 5000 }).catch(() => {});
  await rail.getByRole('group', { name: 'Threshold presets' }).getByRole('button', { name: '50%' }).click();
  await rail.getByRole('checkbox', { name: 'Include cultivars & varieties' }).check();
  const want = `palette=${standard.key}&paletteCultivars=1&paletteMin=50`;
  await page.waitForURL((u) => filterParams(u.href) === want, { timeout: 5000 }).catch(() => {});
  check(filterParams(page.url()) === want, `palette: the control writes ${want} (${filterParams(page.url())})`);
  const settings = paletteSettings(parseAtlasQuery(new URL(page.url()).search).extra)!;
  const label = paletteChipLabel(standard.name, settings);
  if (mobile) await screenBar(page).getByRole('button', { name: /^Map/ }).click();
  check(await chip(page, new RegExp(label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')), mobile), `palette: the chip reads "${label}"`);
  await matchesQuery(page, 'palette: saved standard at 50% with cultivars', mobile);
  await paletteRows(page, 'palette: saved standard', mobile);
  check(await marked(page), 'palette: no page load');

  // A project's plant list as the palette, from its modal: pinned as Reference and drawn as the anchor.
  const anchor = index.records.find((r) => r.type === 'project' && Array.isArray(r.card.location) && r.key === 'project/alder-commons-park') ?? index.records.find((r) => r.type === 'project' && Array.isArray(r.card.location))!;
  await page.goto(`${base}?detail=${anchor.key}`, { waitUntil: 'networkidle' });
  await modalLoaded(page);
  await page.locator('dialog .detail-actions a', { hasText: 'Use plant list as reference palette' }).click();
  await page.waitForURL((u) => u.searchParams.get('palette') === anchor.key, { timeout: 5000 }).catch(() => {});
  // The action sets the default threshold; 25% in the rail's control widens the comparison.
  if (mobile) await screenBar(page).getByRole('button', { name: /^Filters/ }).click();
  const section = rail.getByRole('button', { name: /^Reference palette/ });
  if ((await section.getAttribute('aria-expanded')) !== 'true') await section.click();
  await rail.getByRole('group', { name: 'Threshold presets' }).getByRole('button', { name: '25%' }).click();
  await page.waitForURL((u) => u.searchParams.get('paletteMin') === '25', { timeout: 5000 }).catch(() => {});
  if (mobile) await screenBar(page).getByRole('button', { name: /^Map/ }).click();
  await matchesQuery(page, 'palette: ad hoc from a project at 25%', mobile);
  if (mobile) await screenBar(page).getByRole('button', { name: /^List/ }).click();
  const n = expected(new URL(page.url()).search).projects;
  const pinned = page.locator('.atlas-rows-anchor .atlas-row-reference');
  check((await pinned.getAttribute('data-key')) === anchor.key && ((await pinned.locator('.atlas-reference-tag').textContent()) ?? '') === 'Reference', 'palette: the reference project is pinned on top, tagged Reference');
  const note = ((await page.locator('.atlas-panel-note').textContent()) ?? '').trim();
  check(note === `Reference + ${n} matching project${n === 1 ? '' : 's'}`, `palette: the header reads "${note}"`);
  if (mobile) await screenBar(page).getByRole('button', { name: /^Map/ }).click();
  await paletteRows(page, 'palette: ad hoc from a project', mobile);

  // A Project modal compares the project with the palette above its schedule.
  if (mobile) await screenBar(page).getByRole('button', { name: /^List/ }).click();
  const row = page.locator('.atlas-rows:not(.atlas-rows-anchor) .atlas-row-project .atlas-row-name').first();
  if (await row.count()) {
    await row.click();
    await modalLoaded(page);
    const cmp = page.locator('dialog .palette-comparison');
    check((await cmp.count()) === 1 && ((await cmp.textContent()) ?? '').includes(`Compared with ${anchor.name}`), 'palette: the Project modal shows the comparison');
    const summary = cmp.locator('.palette-missing summary');
    if (await summary.count()) {
      await summary.scrollIntoViewIfNeeded();
      await summary.click();
      check((await cmp.locator('.palette-missing a[data-detail]').count()) > 0, 'palette: Missing from project lists the absent palette species');
    }
    check((await page.locator('dialog .schedule-in-palette').count()) > 0, 'palette: schedule rows in the palette carry In palette');
    await page.keyboard.press('Escape');
  } else check(false, 'palette: the fixture data has a project matching the reference project');

  // A pin's popover states its palette match: a located match alone at the map's center, zoomed past clustering.
  const r = queryAtlas(index, parseAtlasQuery(`?palette=${standard.key}&paletteMin=1`));
  const hit = r.projects.find((p) => Array.isArray(p.record.card.location));
  if (!hit) return check(false, 'palette: a located project matches the standard');
  const [lon, lat] = hit.record.card.location as [number, number];
  await page.goto(`${base}?palette=${standard.key}&paletteMin=1&center=${lon}%2C${lat}&zoom=14`, { waitUntil: 'networkidle' });
  if (mobile) await screenBar(page).getByRole('button', { name: /^Map/ }).click();
  await mapReady(page);
  await page.waitForTimeout(800);
  const box = (await page.locator('.map-canvas canvas').boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  const popup = page.locator('.maplibregl-popup .map-popup-concise');
  await popup.waitFor({ timeout: 5000 }).catch(() => {});
  const f = matchFigure(hit.palette!, 'contains');
  check(((await popup.textContent().catch(() => '')) ?? '').includes(`Palette match: ${f.percent} · ${f.fraction}`), `palette: the pin's popover states its match (${f.percent})`);
}

/** `/map/?…#…` forwards to `/` with the same query string and hash, and the Atlas renders the translated query. */
async function mapRedirect(page: Page, base: string, mobile: boolean) {
  const search = '?plant.form=graminoid&project.state=WA';
  await page.goto(`${base}map/${search}#atlas`, { waitUntil: 'networkidle' });
  await page.waitForURL((u) => u.pathname === new URL(base).pathname, { timeout: 10000 }).catch(() => {});
  const landed = new URL(page.url());
  check(landed.pathname === new URL(base).pathname, `map redirect: /map/ forwards to / (${landed.pathname})`);
  // The Atlas may rewrite the URL to its canonical form (geo.state for project.state); either way it holds the same query.
  const canonical = serializeAtlasQuery(parseAtlasQuery(search));
  check(serializeAtlasQuery(parseAtlasQuery(landed.search)) === canonical, `map redirect: the query string is kept (${landed.search})`);
  check(landed.hash === '#atlas', `map redirect: the hash is kept (${landed.hash})`);
  check((await page.locator('.atlas').count()) === 1, 'map redirect: the Atlas renders');
  if (mobile) await screenBar(page).getByRole('button', { name: /^List/ }).click();
  const want = expected('?plant.form=graminoid&geo.state=WA');
  check((await panelCount(page, 'projects')) === want.projects, `map redirect: Projects panel counts ${want.projects}, as geo.state=WA gives`);
  check((await panelCount(page, 'species')) === want.species, `map redirect: Species panel counts ${want.species}`);
  const nav = (await page.getByRole('navigation', { name: 'Main' }).getByRole('link').allTextContents()).map((t) => t.trim());
  check(nav.join(' · ') === 'Atlas · Contribute · About', `top bar: Atlas · Contribute · About (${nav.join(' · ')})`);
}

const { server, url } = await serve(dist, config.site.base, 4502);
const browser = await chromium.launch();
try {
  for (const vp of viewports) {
    console.log(`${vp.name} ${vp.width}×${vp.height}`);
    for (const task of tasks) {
      const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, hasTouch: vp.mobile });
      const page = await context.newPage();
      page.on('pageerror', (e) => check(false, `page error: ${e.message}`));
      await walk(page, url, task, vp.mobile);
      await context.close();
    }
    for (const run of [mapRedirect, panZoom, pickState, pickEcoregion, drawPolygon, drawRectangle, frameArea, halftoneCell, detailModals, referencePalettes]) {
      const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
      const page = await context.newPage();
      page.on('pageerror', (e) => check(false, `page error: ${e.message}`));
      await run(page, url, vp.mobile);
      await context.close();
    }
  }
} finally {
  await browser.close();
  server.close();
}
console.log(failures ? `${failures} failed` : 'all walkthroughs passed');
process.exit(failures ? 1 : 0);

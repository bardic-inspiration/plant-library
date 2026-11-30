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
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium, type Page } from '@playwright/test';
import { loadConfig } from '../lib/config';
import { serve } from '../lib/serve';
import { parseAtlasQuery, queryAtlas } from '../lib/atlas-query';
import type { LibraryIndex } from '../lib/types';

const MAX_INTERACTIONS = 3;
const config = loadConfig();
const dist = join(config.root, 'site', 'dist');
if (!existsSync(dist)) {
  console.error('site/dist is missing. Run `npm run build` first.');
  process.exit(1);
}
const index = JSON.parse(readFileSync(join(dist, 'library.json'), 'utf8')) as LibraryIndex;

/** What the Atlas should show for a query string: project and used-species counts, and located projects drawn. */
function expected(search: string) {
  const r = queryAtlas(index, parseAtlasQuery(search));
  return { projects: r.projects.length, species: r.usedSpeciesCount, drawn: r.projects.filter((p) => p.record.card.location).length };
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
    const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
    const page = await context.newPage();
    await panZoom(page, url, vp.mobile);
    await context.close();
  }
} finally {
  await browser.close();
  server.close();
}
console.log(failures ? `${failures} failed` : 'all walkthroughs passed');
process.exit(failures ? 1 : 0);

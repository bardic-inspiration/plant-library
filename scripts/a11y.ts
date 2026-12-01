/**
 * npm run a11y — run axe through Playwright on the built site, at a wide and
 * a narrow width, and fail on serious or critical violations. Build first.
 *
 * On a page with a map (the map view, a project's location, a plant's Used
 * on) it first scrolls the map into view and waits for it, fails if no
 * project mark was drawn, and on the map view opens the results sheet on
 * narrow screens, so axe checks the map's controls and the results panel as
 * a reader sees them.
 *
 * The Atlas (`/`) is checked as each of its states shows: on narrow screens
 * every screen (Map, Filters, and List with Projects and with Species), and
 * on wide screens with the map's Overlays menu open too. With a drawn area
 * (the sample with a state, the ecoregion overlay, and an area) it is also
 * checked while drawing, with the drawing banner shown. A sample in Halftone
 * mode checks the mode switch and the halftone's Size and Color controls,
 * the legend (opened), and a cell's hover table and popover. A sample with
 * `detail` is checked with its Plant or Project modal open and loaded,
 * including its compact map, and nothing behind it is clicked.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from '@playwright/test';
import { AxeBuilder } from '@axe-core/playwright';
import { loadConfig } from '../lib/config';
import { serve } from '../lib/serve';
import { samplePages } from '../lib/pages';
import type { LibraryIndex } from '../lib/types';
import { openCell } from './atlas-cells';

const config = loadConfig();
const dist = join(config.root, 'site', 'dist');
if (!existsSync(dist)) {
  console.error('site/dist is missing. Run `npm run build` first.');
  process.exit(1);
}
/** The page's (first) map drew its project, palette, or halftone marks; on a narrow screen, the map view's results sheet is opened. Returns the failures. */
async function checkMap(page: import('@playwright/test').Page, width: number, path: string): Promise<number> {
  // A map loads when it is first in view.
  await page.locator('.map-view').first().scrollIntoViewIfNeeded();
  const view = page.locator('.map-view[data-projects-rendered]').first();
  try {
    await view.waitFor({ timeout: 30000 });
  } catch {
    const status = await page.locator('.map-view').getAttribute('data-status').catch(() => null);
    console.error(`${width}px /${path}: the map didn't finish drawing (status ${status ?? 'none'})`);
    return 1;
  }
  const rendered = Number(await view.getAttribute('data-projects-rendered'));
  // An Atlas query with no matching projects draws none, by design: the map stays so a spatial pick can be undone on it.
  if ((await page.locator('.atlas').count()) > 0 && (await view.getAttribute('data-projects-drawn')) === '0') {
    console.log(`${width}px /${path}: map drew no projects, as none match`);
    return 0;
  }
  if (!(rendered > 0)) {
    console.error(`${width}px /${path}: the map drew no project or palette marks`);
    return 1;
  }
  console.log(`${width}px /${path}: map drew ${rendered} marks`);
  const toggle = page.locator('.sheet-toggle');
  if (await toggle.isVisible()) await toggle.click();
  return 0;
}

type Page = import('@playwright/test').Page;

/** Axe on the page as it stands; returns the serious or critical violations. */
async function axe(page: Page, label: string): Promise<number> {
  await page.waitForTimeout(150);
  const result = await new AxeBuilder({ page: page as never }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  const bad = result.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  for (const v of bad) {
    console.error(`${label}: [${v.impact}] ${v.id} — ${v.help}`);
    for (const n of v.nodes.slice(0, 5)) console.error(`    ${n.target.join(' ')}`);
  }
  const minor = result.violations.length - bad.length;
  console.log(`${label}: ${bad.length ? `${bad.length} serious or critical` : 'ok'}${minor ? ` (${minor} minor)` : ''}`);
  return bad.length;
}

/** The Atlas's other states: each narrow screen, or the Overlays menu on a wide one; and no sideways scroll. */
async function atlasStates(page: Page, width: number, path: string): Promise<number> {
  let n = 0;
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
  if (overflow) {
    console.error(`${width}px /${path}: the page scrolls sideways`);
    n++;
  }
  const bar = page.getByRole('navigation', { name: 'Atlas screens' });
  if (await bar.isVisible()) {
    await bar.getByRole('button', { name: /^Filters/ }).click();
    n += await axe(page, `${width}px /${path} [Filters screen]`);
    await bar.getByRole('button', { name: /^List/ }).click();
    n += await axe(page, `${width}px /${path} [List screen, Projects]`);
    await page.getByRole('group', { name: 'Results list' }).getByRole('button', { name: /^Species/ }).click();
    n += await axe(page, `${width}px /${path} [List screen, Species]`);
    await bar.getByRole('button', { name: /^Map/ }).click();
  } else {
    const overlays = page.getByRole('button', { name: 'Overlays' });
    if (await overlays.count()) {
      await overlays.click();
      n += await axe(page, `${width}px /${path} [Overlays open]`);
      await overlays.click();
    }
  }
  // Halftone: the legend open, then a cell's hover table and its popover listing the projects.
  const legend = page.locator('.halftone-legend');
  if (path.includes('map=halftone') && (await legend.count())) {
    if (!(await legend.evaluate((d) => (d as HTMLDetailsElement).open))) await legend.locator('summary').click();
    n += await axe(page, `${width}px /${path} [halftone legend open]`);
    const cell = await openCell(page, index).catch((e: Error) => (console.error(`${width}px /${path}: ${e.message}`), undefined));
    if (!cell) {
      console.error(`${width}px /${path}: no halftone cell listing projects opened`);
      n++;
    } else n += await axe(page, `${width}px /${path} [halftone cell popover, ${cell.cell.projects.length} projects]`);
    await page.keyboard.press('Escape');
  }
  // Drawing an area: the banner with its shape toggle, over the map.
  const draw = page.getByRole('toolbar', { name: 'Map tools' }).getByRole('button', { name: 'Draw area' });
  if (path.includes('area=') && (await draw.count())) {
    await draw.click();
    await page.locator('.map-draw-banner').waitFor();
    n += await axe(page, `${width}px /${path} [drawing an area]`);
    await page.keyboard.press('Escape');
  }
  return n;
}

/** An open detail modal: loaded, its compact map drawn when it has one, no sideways scroll, and axe over it. */
async function checkModal(page: Page, width: number, path: string): Promise<number> {
  let n = 0;
  try {
    await page.locator('dialog.detail-modal .detail-view').waitFor({ timeout: 15000 });
  } catch {
    console.error(`${width}px /${path}: the detail modal didn't load its contents`);
    return 1;
  }
  const map = page.locator('dialog.detail-modal .map-view');
  if (await map.count()) {
    await map.first().scrollIntoViewIfNeeded();
    await page.locator('dialog.detail-modal .map-view[data-projects-rendered]').first().waitFor({ timeout: 30000 }).catch(() => {
      console.error(`${width}px /${path}: the modal's map didn't finish drawing`);
      n++;
    });
  }
  const overflow = await page.locator('dialog.detail-modal .detail-body').evaluate((b) => b.scrollWidth > b.clientWidth);
  if (overflow) {
    console.error(`${width}px /${path}: the modal scrolls sideways`);
    n++;
  }
  return n + (await axe(page, `${width}px /${path} [detail modal open]`));
}

const index = JSON.parse(readFileSync(join(dist, 'library.json'), 'utf8')) as LibraryIndex;
const { server, url } = await serve(dist, config.site.base, 4500);
const browser = await chromium.launch();
let failures = 0;
try {
  for (const [width, height] of [[1280, 800], [360, 740]]) {
    const context = await browser.newContext({ viewport: { width, height } });
    for (const path of samplePages(dist)) {
      const page = await context.newPage();
      await page.goto(url + path, { waitUntil: 'networkidle' });
      if (path.includes('detail=')) {
        failures += await checkModal(page, width, path);
        await page.close();
        continue;
      }
      if (path.startsWith('map/') || (await page.locator('.map-view').count()) > 0) failures += await checkMap(page, width, path);
      failures += await axe(page, `${width}px /${path}`);
      if (await page.locator('.atlas').count()) failures += await atlasStates(page, width, path);
      await page.close();
    }
    await context.close();
  }
} finally {
  await browser.close();
  server.close();
}
process.exit(failures ? 1 : 0);

/**
 * npm run snapshots — full-page screenshots of the sample pages at phone and
 * desktop widths into snapshots/ (git-ignored), for reviewing a styling
 * change side by side. Build first. The Halftone sample is also taken with
 * a cell's popover open (`-cell`).
 */
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from '@playwright/test';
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
const index = JSON.parse(readFileSync(join(dist, 'library.json'), 'utf8')) as LibraryIndex;
const out = join(config.root, 'snapshots');
mkdirSync(out, { recursive: true });
const { server, url } = await serve(dist, config.site.base, 4501);
const browser = await chromium.launch();
try {
  for (const [width, height] of [[360, 740], [1280, 800]]) {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2 });
    for (const path of samplePages(dist)) {
      await page.goto(url + path, { waitUntil: 'networkidle' });
      const name = `${(path.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '') || 'library')}-${width}.png`;
      await page.screenshot({ path: join(out, name), fullPage: true });
      console.log(`snapshots/${name}`);
      const halftone = path.includes('map=halftone') && (await page.locator('.map-view[data-projects-rendered]').waitFor({ timeout: 30000 }).then(() => true, () => false));
      if (halftone && (await openCell(page, index).catch(() => undefined))) {
        const cell = name.replace(/\.png$/, '-cell.png');
        await page.screenshot({ path: join(out, cell) });
        console.log(`snapshots/${cell}`);
      }
    }
    await page.close();
  }
} finally {
  await browser.close();
  server.close();
}

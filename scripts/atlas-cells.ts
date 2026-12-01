/**
 * Where to click halftone cells in the built Atlas, for `npm run a11y`,
 * `npm run e2e`, and `npm run snapshots`: the cells the page bins for a
 * query at a known center and zoom, binned here the same way
 * (lib/halftone.ts), with their places on the page.
 */
import { parseAtlasQuery, queryAtlas } from '../lib/atlas-query';
import { binHalftone, cellDrillDown, halftoneView, type HalftoneCell } from '../lib/halftone';
import { atlasHalftoneProjects } from '../lib/map-data';
import type { LibraryIndex } from '../lib/types';

export type Box = { x: number; y: number; width: number; height: number };

/** Where a lon/lat is on the page, for a map at a known center and zoom (Web Mercator, MapLibre's 512-pixel world). */
export function screenPoint(box: Box, center: [number, number], zoom: number, [lon, lat]: readonly [number, number]): [number, number] {
  const size = 512 * 2 ** zoom;
  const x = (l: number) => ((l + 180) / 360) * size;
  const y = (l: number) => ((1 - Math.log(Math.tan(Math.PI / 4 + (l * Math.PI) / 360)) / Math.PI) / 2) * size;
  return [box.x + box.width / 2 + x(lon) - x(center[0]), box.y + box.height / 2 + y(lat) - y(center[1])];
}

export interface CellTarget {
  cell: HalftoneCell;
  /** What a click does. */
  action: 'list' | 'zoom';
  point: [number, number];
}

/**
 * The cells of a halftone query (its URL must hold `center` and `zoom`) that
 * sit inside the canvas, 24 px clear of its edges and of the boxes to avoid
 * (the toolbar, the legend, the zoom buttons), most projects first.
 */
export function cellTargets(index: LibraryIndex, search: string, box: Box, avoid: readonly Box[] = []): CellTarget[] {
  const q = parseAtlasQuery(search);
  const center = (q.extra.center ?? '').split(',').map(Number) as [number, number];
  const zoom = Number(q.extra.zoom);
  if (center.length !== 2 || !center.every(Number.isFinite) || !Number.isFinite(zoom)) throw new Error(`cellTargets: ${search} has no center and zoom`);
  const result = queryAtlas(index, q);
  const view = halftoneView(q.extra, result.plantFilterActive, q.species.length);
  const out = binHalftone(atlasHalftoneProjects(result), { zoom, encode: view.encode, color: view.color, species: q.species });
  const located = new Map(index.records.map((r) => [r.key, r.card.location as [number, number] | undefined]));
  const m = 24;
  const inside = ([x, y]: [number, number], b: Box, pad: number) => x > b.x - pad && x < b.x + b.width + pad && y > b.y - pad && y < b.y + b.height + pad;
  return out.cells
    .map((cell) => ({ cell, action: cellDrillDown(cell, (k) => located.get(k), out.legend.tierZoom).action, point: screenPoint(box, center, zoom, cell.center) }))
    .filter(({ point }) => inside(point, { x: box.x + m, y: box.y + m, width: box.width - 2 * m, height: box.height - 2 * m }, 0) && !avoid.some((b) => inside(point, b, m)))
    .sort((a, b) => b.cell.projects.length - a.cell.projects.length || a.cell.id.localeCompare(b.cell.id));
}

type Page = import('@playwright/test').Page;

/**
 * On a halftone page at a known view, close the legend if it is open, hover
 * a cell of at least `min` projects that lists them (its hover table shows),
 * and click it (its popover opens). Returns the cell, or undefined when no
 * such cell is in view.
 */
export async function openCell(page: Page, index: LibraryIndex, min = 2): Promise<CellTarget | undefined> {
  const legend = page.locator('.halftone-legend');
  if ((await legend.count()) && (await legend.evaluate((d) => (d as HTMLDetailsElement).open))) await legend.locator('summary').click();
  const canvas = (await page.locator('.map-canvas canvas').boundingBox())!;
  const avoid: Box[] = [];
  for (const sel of ['.map-toolbar', '.halftone-legend', '.maplibregl-ctrl-top-right', '.maplibregl-ctrl-bottom-right']) {
    const b = await page.locator(sel).first().boundingBox().catch(() => null);
    if (b) avoid.push(b);
  }
  const target = cellTargets(index, new URL(page.url()).search, canvas, avoid).find((c) => c.action === 'list' && c.cell.projects.length >= min);
  if (!target) return undefined;
  await page.mouse.move(...target.point);
  await page.locator('.halftone-cell-tip').waitFor({ timeout: 5000 });
  await page.mouse.click(...target.point);
  await page.locator('.halftone-cell-popover').waitFor({ timeout: 5000 });
  return target;
}

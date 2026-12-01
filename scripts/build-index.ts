/**
 * npm run build:index — validate, derive, resolve refs, and write the
 * site's data: site/public/library.json (the lean index), the full entries
 * under site/public/data/ (each with a plant list also as a CSV schedule,
 * and each plant and project also as the detail view its modal loads),
 * site/public/analysis.json (what the map page's per-region view reads), and the plant images under site/public/assets/.
 * The output is sorted and has no timestamps, so two builds of the same
 * content are byte-identical.
 */
import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildData } from '../lib/build-data';
import { formatReport } from '../lib/library';
import { ANALYSIS_FILE, analysisFile } from '../lib/analysis-data';
import { scheduleCsv, schedulePlant, scheduleRows } from '../lib/export';
import { detailView } from '../lib/detail-view';
import type { PlantData, PlantListItem } from '../lib/types';

const data = buildData();
const { report, config, dataRoot } = data.library;
if (report.errors.length) {
  console.error(formatReport({ errors: report.errors, warnings: [] }));
  console.error(`\nbuild:index stopped: ${report.errors.length} validation errors`);
  process.exit(1);
}

const pub = join(config.root, 'site', 'public');
mkdirSync(pub, { recursive: true });
writeFileSync(join(pub, 'library.json'), JSON.stringify(data.index) + '\n');
const plants = new Map(data.entries.filter((b) => b.entry.type === 'plant').map((b) => [b.key, b.entry.data as unknown as PlantData] as const));
writeFileSync(join(pub, ANALYSIS_FILE), JSON.stringify(analysisFile(data.projects, plants, config.overlays)) + '\n');

const dataDir = join(pub, 'data');
rmSync(dataDir, { recursive: true, force: true });
for (const b of data.entries) {
  const dir = join(dataDir, b.entry.type);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, `${b.entry.id}.json`), JSON.stringify(b.entry, null, 2) + '\n');
  // A plant's or project's detail view, which the Atlas's detail modal loads on demand (lib/detail-view.ts).
  const view = detailView(b.key, data);
  if (view) writeFileSync(join(dir, `${b.entry.id}.view.json`), JSON.stringify(view) + '\n');
  // A project's or palette's plant list, as the CSV schedule its page offers.
  const list = (b.entry.data as { plantList?: PlantListItem[] }).plantList;
  if (list) {
    const plant = (k: string) => {
      const t = data.byKey.get(k);
      return t?.entry.type === 'plant' ? schedulePlant(t.entry.data as unknown as PlantData) : undefined;
    };
    writeFileSync(join(dir, `${b.entry.id}.csv`), scheduleCsv(scheduleRows(list, plant)));
  }
}

const assets = join(pub, 'assets');
rmSync(assets, { recursive: true, force: true });
if (existsSync(join(dataRoot, 'assets'))) cpSync(join(dataRoot, 'assets'), assets, { recursive: true, filter: (src) => !src.endsWith('.gitkeep') });

if (data.library.fixtureData) console.log(`build:index is using the fixture library at ${dataRoot}`);
console.log(`build:index wrote ${data.index.records.length} records and ${data.index.facets.length} facets`);

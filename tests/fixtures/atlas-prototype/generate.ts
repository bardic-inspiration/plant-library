/**
 * Writes data.json for the question-bar Atlas prototype (spec/v1.1.0): the library's
 * fixture projects plus a seeded set of generated ones, the plants they list, simplified
 * state outlines, and the labels the page needs.
 *
 *   npm run build:index
 *   npx tsx tests/fixtures/atlas-prototype/generate.ts
 *
 * Generated projects are made up: each sits near a West Coast city, takes its state,
 * county, and ecoregion from geo/, and lists plants drawn by how often the fixture
 * projects use them in the same state, ecoregion, and project type. The library holds
 * no native ranges, so a short list of familiar Northwest species is weighted toward
 * WA and OR by hand. Nothing here is real project data.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { repoRoot } from '../../../lib/config';
import { featureAt } from '../../../lib/geo';
import { loadGeo } from '../../../lib/geo-load';

const SEED = 7;
const GENERATED = 420;

interface IndexFacet { key: string; values: { id: string; label: string }[] }
interface IndexRecord {
  type: string;
  id: string;
  name: string;
  facets: Record<string, string[]>;
  card?: { place?: string; location?: [number, number]; projectType?: string; status?: string; sizeAcres?: number; commonName?: string; form?: string; quantities?: Record<string, number> };
}
export interface PrototypeProject {
  id: string;
  name: string;
  type: string;
  status: string;
  place: string;
  state: string;
  eco: string;
  county: string;
  loc: [number, number];
  acres: number;
  /** Plant id → quantity listed (0 when the list gives none). */
  q: Record<string, number>;
  /** Present on generated projects. */
  gen?: 1;
}

// Park–Miller, as tests/map.test.ts uses for its generated projects.
let s = SEED;
const rand = () => (s = (s * 16807) % 2147483647) / 2147483647;
const gauss = () => Math.sqrt(-2 * Math.log(rand() || 1e-9)) * Math.cos(2 * Math.PI * rand());
const pick = <T>(xs: readonly T[]): T => xs[Math.floor(rand() * xs.length)];
function weighted<T>(xs: readonly T[], w: (x: T) => number): T {
  const total = xs.reduce((a, x) => a + w(x), 0);
  let r = rand() * total;
  for (const x of xs) if ((r -= w(x)) <= 0) return x;
  return xs[xs.length - 1];
}

// A firm with offices in the big metros and lighter work elsewhere: [name, state, lon, lat, weight].
const CITIES: [string, string, number, number, number][] = [
  ['Seattle', 'WA', -122.33, 47.61, 10], ['Tacoma', 'WA', -122.44, 47.25, 4], ['Bellevue', 'WA', -122.2, 47.61, 4], ['Everett', 'WA', -122.2, 47.98, 2],
  ['Olympia', 'WA', -122.9, 47.04, 2], ['Bellingham', 'WA', -122.48, 48.75, 2], ['Spokane', 'WA', -117.43, 47.66, 3], ['Yakima', 'WA', -120.51, 46.6, 1],
  ['Tri-Cities', 'WA', -119.18, 46.23, 1], ['Vancouver', 'WA', -122.66, 45.64, 2], ['Wenatchee', 'WA', -120.31, 47.42, 1],
  ['Portland', 'OR', -122.68, 45.52, 10], ['Beaverton', 'OR', -122.8, 45.49, 3], ['Salem', 'OR', -123.03, 44.94, 3], ['Eugene', 'OR', -123.09, 44.05, 4],
  ['Corvallis', 'OR', -123.26, 44.56, 2], ['Bend', 'OR', -121.31, 44.06, 3], ['Medford', 'OR', -122.87, 42.33, 2], ['Astoria', 'OR', -123.83, 46.19, 1], ['Hood River', 'OR', -121.52, 45.71, 1],
  ['San Francisco', 'CA', -122.42, 37.77, 9], ['Oakland', 'CA', -122.27, 37.8, 5], ['San Jose', 'CA', -121.89, 37.34, 5], ['Sacramento', 'CA', -121.49, 38.58, 5],
  ['Santa Rosa', 'CA', -122.71, 38.44, 2], ['Berkeley', 'CA', -122.27, 37.87, 2], ['Davis', 'CA', -121.74, 38.54, 1], ['Redding', 'CA', -122.39, 40.59, 1], ['Arcata', 'CA', -124.08, 40.87, 1],
  ['Monterey', 'CA', -121.89, 36.6, 1], ['Fresno', 'CA', -119.79, 36.74, 2], ['Santa Barbara', 'CA', -119.7, 34.42, 2], ['Los Angeles', 'CA', -118.24, 34.05, 10],
  ['Pasadena', 'CA', -118.14, 34.15, 3], ['Long Beach', 'CA', -118.19, 33.77, 3], ['Irvine', 'CA', -117.82, 33.68, 4], ['Riverside', 'CA', -117.4, 33.95, 2],
  ['San Diego', 'CA', -117.16, 32.72, 6], ['Ventura', 'CA', -119.23, 34.27, 2], ['Truckee', 'CA', -120.18, 39.33, 1],
];
const TYPE_WEIGHT: Record<string, number> = { park: 4, campus: 3, streetscape: 4, commercial: 4, civic: 3, stormwater: 3, restoration: 2, residential: 4 };
const NOUN: Record<string, string[]> = {
  park: ['Park', 'Commons', 'Green', 'Meadow Park'], campus: ['Campus', 'Quad', 'Learning Center'], streetscape: ['Green Street', 'Avenue Streetscape', 'Boulevard'],
  commercial: ['Plaza', 'Offices', 'Market Hall'], civic: ['Civic Center', 'Library Grounds', 'City Hall'], stormwater: ['Bioswale', 'Rain Garden', 'Stormwater Park'],
  restoration: ['Creek Restoration', 'Riparian Corridor', 'Wetland'], residential: ['Courtyards', 'Housing', 'Terrace Homes'],
};
const ADJ = ['North', 'South', 'East', 'West', 'Riverside', 'Hillside', 'Oak', 'Cedar', 'Willow', 'Alder', 'Madrone', 'Harbor', 'Mill', 'Lakeview', 'Canyon', 'Ridge', 'Union', 'Station', 'Old Town', 'Mission'];
/** Quantity range per plant form, drawn log-uniformly. */
const QTY: Record<string, [number, number]> = { tree: [4, 60], shrub: [20, 400], forb: [80, 1500], graminoid: [100, 2500], fern: [20, 300], vine: [10, 120] };
const NORTHWEST = new Set(['quercus-garryana', 'pseudotsuga-menziesii', 'thuja-plicata', 'acer-circinatum', 'polystichum-munitum', 'mahonia-aquifolium', 'gaultheria-shallon', 'camassia-quamash', 'festuca-roemeri', 'acer-macrophyllum', 'tsuga-heterophylla', 'oemleria-cerasiformis', 'mahonia-nervosa']);

const root = repoRoot();
const index = JSON.parse(readFileSync(join(root, 'site', 'public', 'atlas.json'), 'utf8')) as { facets: IndexFacet[]; records: IndexRecord[] };
const geo = loadGeo(root);
const labelsOf = (key: string) => Object.fromEntries((index.facets.find((f) => f.key === key)?.values ?? []).map((v) => [v.id, v.label]));
const first = (r: IndexRecord, k: string) => r.facets[k]?.[0] ?? '';

const fixtures: PrototypeProject[] = index.records
  .filter((r) => r.type === 'project' && r.card?.location)
  .map((r) => {
    const c = r.card!;
    const q: Record<string, number> = {};
    for (const k of r.facets['project.usesPlant'] ?? []) q[k.split('/')[1]] = 0;
    for (const [k, v] of Object.entries(c.quantities ?? {})) q[k.split('/')[1]] = v;
    return { id: r.id, name: r.name, type: c.projectType ?? '', status: c.status ?? '', place: c.place ?? '', state: first(r, 'project.state'), eco: first(r, 'project.ecoregion'), county: first(r, 'project.county'), loc: c.location!, acres: c.sizeAcres ?? 0, q };
  });
const used = new Set(fixtures.flatMap((p) => Object.keys(p.q)));
const plants = Object.fromEntries(
  index.records.filter((r) => r.type === 'plant' && used.has(r.id)).map((r) => [r.id, { b: r.name, c: r.card?.commonName ?? '', f: first(r, 'plant.form') }]),
);

// How often the fixture projects use each plant, overall and by state, ecoregion, and type.
const count = (key: (p: PrototypeProject) => string) => {
  const m = new Map<string, Map<string, number>>();
  for (const p of fixtures) for (const k of Object.keys(p.q)) if (plants[k]) {
    const g = m.get(key(p)) ?? m.set(key(p), new Map()).get(key(p))!;
    g.set(k, (g.get(k) ?? 0) + 1);
  }
  return (g: string, k: string) => m.get(g)?.get(k) ?? 0;
};
const overall = count(() => '');
const byState = count((p) => p.state);
const byEco = count((p) => p.eco);
const byType = count((p) => p.type);
const plantIds = Object.keys(plants).filter((k) => overall('', k) > 0);

const generated: PrototypeProject[] = [];
const types = Object.keys(TYPE_WEIGHT);
for (let tries = 0; generated.length < GENERATED && tries < 10000; tries++) {
  const [city, st, clon, clat] = weighted(CITIES, (c) => c[4]);
  const spread = pick([0.06, 0.12, 0.25]);
  const lon = clon + (gauss() * spread) / Math.cos((clat * Math.PI) / 180);
  const lat = clat + gauss() * spread;
  if (featureAt(geo.states, lon, lat)?.id !== st) continue;
  const county = featureAt(geo.counties, lon, lat);
  const eco = featureAt(geo.ecoregions, lon, lat);
  if (!county || !eco) continue;
  const type = weighted(types, (t) => TYPE_WEIGHT[t]);
  const weight = (k: string) => {
    let w = (1 + overall('', k)) * (1 + 2 * byState(st, k)) * (1 + byEco(eco.id, k)) * (1 + 0.5 * byType(type, k));
    if (NORTHWEST.has(k)) w *= st !== 'CA' ? 4 : lat > 39 ? 1.2 : 0.15;
    return w;
  };
  const pool = [...plantIds];
  const q: Record<string, number> = {};
  for (let n = 6 + Math.floor(rand() * 13); n > 0 && pool.length; n--) {
    const k = weighted(pool, weight);
    pool.splice(pool.indexOf(k), 1);
    const [a, b] = QTY[plants[k].f] ?? [10, 200];
    q[k] = Math.max(5, Math.round(Math.exp(Math.log(a) + rand() * (Math.log(b) - Math.log(a))) / 5) * 5);
  }
  generated.push({
    id: `gen-${String(generated.length + 1).padStart(3, '0')}`,
    name: `${pick(ADJ)} ${pick(NOUN[type])}`,
    type,
    status: rand() < 0.2 ? 'proposed' : 'constructed',
    place: `${city}, ${st}`,
    state: st,
    eco: eco.id,
    county: county.id,
    loc: [Math.round(lon * 1e4) / 1e4, Math.round(lat * 1e4) / 1e4],
    acres: Math.round(Math.exp(1.3 + 0.9 * gauss()) * 10) / 10,
    q,
    gen: 1,
  });
}

// State outlines, thinned to vertices more than ~1 km apart (Manhattan, in degrees), at 3 decimals.
const states = geo.states.map((f) => ({
  id: f.id,
  name: f.name,
  rings: f.polygons.flat().map((ring) => {
    const out: number[][] = [];
    for (const [x, y] of ring) {
      const last = out[out.length - 1];
      if (!last || Math.abs(x - last[0]) + Math.abs(y - last[1]) > 0.01) out.push([Math.round(x * 1e3) / 1e3, Math.round(y * 1e3) / 1e3]);
    }
    return out;
  }).filter((r) => r.length >= 4),
}));

const data = {
  states,
  projects: [...fixtures, ...generated],
  plants,
  labels: {
    form: labelsOf('plant.form'),
    type: labelsOf('project.projectType'),
    state: labelsOf('project.state'),
    eco: Object.fromEntries(geo.ecoregions.map((f) => [f.id, f.name])),
    county: Object.fromEntries(geo.counties.map((f) => [f.id, `${f.name} County, ${f.props.state}`])),
  },
};
writeFileSync(join(root, 'tests', 'fixtures', 'atlas-prototype', 'data.json'), JSON.stringify(data));
console.log(`data.json: ${fixtures.length} fixture projects, ${generated.length} generated, ${Object.keys(plants).length} plants`);

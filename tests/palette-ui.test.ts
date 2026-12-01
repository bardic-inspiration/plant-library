import { describe, expect, it } from 'vitest';
import { buildData } from '../lib/build-data';
import { parseAtlasQuery, queryAtlas, serializeAtlasQuery } from '../lib/atlas-query';
import { atlasActiveChips } from '../lib/atlas-search';
import { recordNameIndex } from '../lib/export';
import { atlasMapResults, projectFacts, projectFeatures } from '../lib/map-data';
import {
  formatPercent,
  matchFigure,
  paletteChipLabel,
  paletteFromCsv,
  paletteRefName,
  paletteSettings,
  withPaletteSettings,
  type PaletteMatch,
} from '../lib/palette-match';
import { FIXTURES } from './helpers';

/** A5: the Reference palette interface's pure parts (docs/site.md#reference-palette-control, #112). */

const index = buildData({ dataRoot: FIXTURES }).index;
const byKey = new Map(index.records.map((r) => [r.key, r]));
const match = (numerator: number, denominator: number): PaletteMatch => ({
  shared: numerator,
  numerator,
  denominator,
  percent: denominator ? (numerator / denominator) * 100 : null,
  meets: true,
  skipped: 0,
});

describe('match figures', () => {
  it('rounds to a whole percent, never up to 100% or down to 0%', () => {
    expect(formatPercent(12 / 14 * 100)).toBe('86%');
    expect(formatPercent(99.6)).toBe('99%');
    expect(formatPercent(100)).toBe('100%');
    expect(formatPercent(0.3)).toBe('1%');
    expect(formatPercent(0)).toBe('0%');
    expect(formatPercent(null)).toBe('—');
  });

  it('states the fraction in the mode’s own unit', () => {
    expect(matchFigure(match(12, 14), 'contains')).toEqual({ percent: '86%', fraction: '12/14 palette species' });
    expect(matchFigure(match(11, 12), 'from')).toEqual({ percent: '92%', fraction: '11/12 project species' });
    expect(matchFigure(match(950, 1000), 'from-qty')).toEqual({ percent: '95%', fraction: '950/1,000 plants' });
  });

  it('labels the chip by mode', () => {
    expect(paletteChipLabel('PNW Rain Garden', { min: 75, mode: 'contains', cultivars: false })).toBe('Palette: PNW Rain Garden ≥ 75%');
    expect(paletteChipLabel('PNW Rain Garden', { min: 75, mode: 'from', cultivars: false })).toBe('Palette: ≥ 75% from PNW Rain Garden');
    expect(paletteChipLabel('PNW Rain Garden', { min: 50, mode: 'from-qty', cultivars: true })).toBe('Palette: ≥ 50% from PNW Rain Garden (by quantity), with cultivars');
  });

  it('names the reference', () => {
    expect(paletteRefName('custom', byKey)).toBe('Selected species');
    expect(paletteRefName('project/bothell-main-street', byKey)).toBe(byKey.get('project/bothell-main-street')!.name);
    expect(paletteRefName('palette/gone', byKey)).toBe('palette/gone');
  });
});

describe('setting the palette', () => {
  it('writes canonical parameters and keeps the others', () => {
    const extra = withPaletteSettings({ zoom: '7', paletteMode: 'from' }, { ref: 'palette/bioswale-bottom', min: 50, mode: 'contains', cultivars: true });
    expect(extra).toEqual({ zoom: '7', palette: 'palette/bioswale-bottom', paletteMin: '50', paletteCultivars: '1' });
    const q = parseAtlasQuery(`?${new URLSearchParams(extra)}`);
    expect(paletteSettings(q.extra)).toEqual({ ref: 'palette/bioswale-bottom', min: 50, mode: 'contains', cultivars: true });
    expect(serializeAtlasQuery({ ...q, extra: withPaletteSettings(q.extra, null) })).toBe('?zoom=7');
  });

  it('clamps the threshold to 1–100', () => {
    expect(withPaletteSettings({}, { ref: 'custom', min: 140, mode: 'from-qty', cultivars: false })).toEqual({ palette: 'custom', paletteMin: '100', paletteMode: 'from-qty' });
    expect(withPaletteSettings({}, { ref: 'custom', min: 0, mode: 'from', cultivars: false }).paletteMin).toBe('1');
  });

  it('the active chip reads the settings', () => {
    const q = parseAtlasQuery('?palette=project/bothell-main-street&paletteMin=50&paletteMode=from');
    const chip = atlasActiveChips(index, q).find((c) => c.kind === 'palette');
    expect(chip?.label).toBe(`Palette: ≥ 50% from ${byKey.get('project/bothell-main-street')!.name}`);
  });
});

describe('a CSV schedule as the palette', () => {
  const names = recordNameIndex(index.records);
  it('keeps the library species once and counts the names it lacks', () => {
    const csv = 'Botanical name,Quantity\nThuja plicata,5\nPolystichum munitum,40\nThuja plicata,2\nNotaplant imaginarius,3\nNotaplant imaginarius,1\n';
    expect(paletteFromCsv(csv, names)).toEqual({ species: ['plant/polystichum-munitum', 'plant/thuja-plicata'], unsourced: 1 });
  });

  it('refuses a file that isn’t a schedule', () => {
    expect(paletteFromCsv('Name\nThuja plicata\n', names).error).toMatch(/Botanical name/);
  });

  it('serves as palette=custom', () => {
    const { species } = paletteFromCsv('Botanical name\nThuja plicata\nPolystichum munitum\n', names);
    const res = queryAtlas(index, { ...parseAtlasQuery(''), species, extra: withPaletteSettings({}, { ref: 'custom', min: 100, mode: 'contains', cultivars: false }) });
    expect(res.projects.map((p) => p.record.key).sort()).toEqual(['project/bothell-main-street', 'project/pine-street-trees']);
  });
});

describe('the map under a palette', () => {
  it('draws only the matches, each with its match line, and the reference project as the anchor', () => {
    const res = queryAtlas(index, parseAtlasQuery('?palette=project/bothell-main-street&paletteMin=25'));
    const drawn = atlasMapResults(res);
    const anchor = drawn.projects.get('project/bothell-main-street');
    expect(anchor).toMatchObject({ reference: true, paletteMatch: '100% · 4/4 palette species' });
    const located = res.projects.filter((p) => p.record.card.location);
    expect(drawn.projects.size).toBe(located.length + 1);
    for (const p of located) expect(drawn.projects.get(p.record.key)?.paletteMatch).toMatch(/^\d+% · \d+\/4 palette species$/);
    const f = projectFeatures(index.records, drawn).features.find((x) => x.properties.key === 'project/bothell-main-street')!;
    expect(f.properties.reference).toBe(true);
    expect(projectFacts(byKey.get(f.properties.key), f.properties, (id) => id)).toEqual(expect.arrayContaining(['Reference palette', 'Palette match: 100% · 4/4 palette species']));
  });

  it('draws no anchor for a saved standard', () => {
    const res = queryAtlas(index, parseAtlasQuery('?palette=palette/bioswale-bottom&paletteMin=1'));
    expect([...atlasMapResults(res).projects.values()].some((p) => p.reference)).toBe(false);
  });
});

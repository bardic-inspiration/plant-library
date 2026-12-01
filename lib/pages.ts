/** The pages the a11y and snapshot runs visit: one of each kind in the built site. Node only. */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { encodeList, SHARE_PARAM } from './workspace';
import { PRINT_SHEETS } from './export';

export function samplePages(dist: string): string[] {
  // The Atlas: opening state, a filtered state (Flagship Task 2), free-text search, zero matching projects, spatial filters (a state, the ecoregion overlay, and a drawn area), and Halftone mode at a known view (so the checks can click its cells).
  // The map view with plants and a selected region: what gets planted there.
  const pages = ['', '?geo.state=WA&plant.form=graminoid', '?q=fern', '?geo.state=WA&plant.form=vine&project.projectType=civic', '?geo.state=WA&overlays=ecoregions&area=-123.2,47.1;-122.6,47;-122.7,44;-123.4,44.1', '?map=halftone&plant.form=shrub&center=-122.4,45.6&zoom=5.5', 'map/', 'map/?plant.form=shrub&project.state=WA', 'about/', 'styleguide/'];
  for (const type of ['plant', 'project', 'palette']) {
    const dir = join(dist, type);
    if (!existsSync(dir)) continue;
    const first = readdirSync(dir).sort()[0];
    if (first) pages.push(`${type}/${first}/`);
  }
  // A plant page with its "Used on" section, when any plant is on a project.
  const plants = join(dist, 'plant');
  if (existsSync(plants)) {
    const used = readdirSync(plants).sort().find((id) => readFileSync(join(plants, id, 'index.html'), 'utf8').includes('id="used-heading"'));
    if (used && !pages.includes(`plant/${used}/`)) pages.push(`plant/${used}/`);
  }
  // The Atlas with a detail modal open (spec/v1.0.0 A4): a plant used on projects, over a filtered Atlas as a shared URL gives it, and a project.
  const views = (type: string) => {
    const dir = join(dist, 'data', type);
    return existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.view.json')).sort() : [];
  };
  const usedView = views('plant').find((f) => (JSON.parse(readFileSync(join(dist, 'data', 'plant', f), 'utf8')) as { usedOn?: object }).usedOn);
  if (usedView) pages.push(`?geo.state=WA&detail=plant/${usedView.replace(/\.view\.json$/, '')}`);
  const projectView = views('project')[0];
  if (projectView) pages.push(`?detail=project/${projectView.replace(/\.view\.json$/, '')}`);
  // A reference palette (spec/v1.0.0 A5): a saved standard with cultivars, a project's list as the anchored ad hoc palette, and a Project modal compared with it.
  const standard = existsSync(join(dist, 'palette')) ? readdirSync(join(dist, 'palette')).sort()[0] : undefined;
  if (standard) pages.push(`?palette=palette/${standard}&paletteMin=25&paletteCultivars=1`);
  if (projectView) {
    const ref = `project/${projectView.replace(/\.view\.json$/, '')}`;
    pages.push(`?palette=${ref}&paletteMin=25&paletteCultivars=1`);
    const other = views('project')[1];
    if (other) pages.push(`?palette=${ref}&paletteMin=25&detail=project/${other.replace(/\.view\.json$/, '')}`);
  }
  // A palette page with its location map, when any palette's site has a location.
  const palettes = join(dist, 'palette');
  if (existsSync(palettes)) {
    const located = readdirSync(palettes).sort().find((id) => readFileSync(join(palettes, id, 'index.html'), 'utf8').includes('id="location-heading"'));
    if (located && !pages.includes(`palette/${located}/`)) pages.push(`palette/${located}/`);
  }
  // The workspace, empty and holding a palette's list opened by its share link.
  if (existsSync(join(dist, 'workspace'))) {
    pages.push('workspace/');
    const dataDir = join(dist, 'data', 'palette');
    const first = existsSync(dataDir) ? readdirSync(dataDir).filter((f) => f.endsWith('.json')).sort()[0] : undefined;
    if (first) {
      const e = JSON.parse(readFileSync(join(dataDir, first), 'utf8')) as { name?: string; data: { site?: object; plantList: [] } };
      const list = encodeList({ name: e.name ?? first, site: e.data.site ?? {}, lines: e.data.plantList });
      pages.push(`workspace/?${SHARE_PARAM}=${list}`);
      // The print view: that list's schedule, and its plants' cut sheets.
      if (existsSync(join(dist, 'print'))) pages.push(`print/?${SHARE_PARAM}=${list}`, `print/?${PRINT_SHEETS}=1&${SHARE_PARAM}=${list}`);
      // Submit palette, from that list.
      if (existsSync(join(dist, 'contribute'))) pages.push(`contribute/?form=add&type=palette&${SHARE_PARAM}=${list}`);
    }
  }
  // The compare page, empty, with two plants used on projects, and with two regions holding projects.
  const analysis = join(dist, 'analysis.json');
  if (existsSync(join(dist, 'compare')) && existsSync(analysis)) {
    pages.push('compare/');
    const file = JSON.parse(readFileSync(analysis, 'utf8')) as { projects: { geo: { state?: string }; data: { plantList: { plant: string | { ref: string } }[] } }[] };
    const used = [...new Set(file.projects.flatMap((p) => p.data.plantList.flatMap((i) => (typeof i.plant === 'string' ? [] : [i.plant.ref]))))].sort();
    const states = [...new Set(file.projects.flatMap((p) => (p.geo.state ? [p.geo.state] : [])))].sort();
    if (used.length >= 2) pages.push(`compare/?plants=${used.slice(0, 2).join(',')}`);
    if (states.length >= 2) pages.push(`compare/?regions=state:${states[0]},state:${states[1]}`);
  }
  // Every contribution form (spec: submissions.md, Done when: a11y passes on every form).
  if (existsSync(join(dist, 'contribute'))) {
    pages.push('contribute/', 'contribute/?form=add&type=plant', 'contribute/?form=add&type=project', 'contribute/?form=photo', 'contribute/?form=edit');
    const plant = existsSync(plants) ? readdirSync(plants).sort()[0] : undefined;
    if (plant) for (const form of ['edit', 'photo', 'note']) pages.push(`contribute/?form=${form}&target=plant/${plant}`);
  }
  return pages;
}

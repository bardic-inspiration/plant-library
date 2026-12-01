/**
 * A plant's or project's detail view (docs/site.md, Detail modals and Plant
 * page / Project page): every fact the detail shows, formatted once, as
 * plain JSON. The standalone page renders it at build, and the build writes
 * it beside the entry as `data/<type>/<id>.view.json` for the Atlas's detail
 * modal to load on demand (site/src/lib/detail.ts `detailViewUrl`, P3, P10).
 * Build-time only (it reads the build's data); the client imports its types. Both render it through the same
 * components (site/src/components/ui/PlantDetail.tsx, ProjectDetail.tsx), so
 * wording, units, and figures can't drift between them.
 *
 * Links carry where they go in two ways at once: an `href` a standalone page
 * follows, and for the modal either `detail` (another entry, opened in
 * place) or `atlas` (an Atlas action: a filter, species, or palette, merged
 * into the live Atlas, lib/atlas-query.ts `mergeAtlasParams`).
 */
import { plantDistribution } from './analysis';
import { atlasParams } from './atlas-query';
import type { BuildData, BuiltEntry, ScheduleLine } from './build-data';
import { compatPlants, scheduleLines } from './build-data';
import { renderCitation } from './citation';
import type { Compatibility } from './compat';
import { NOTE_TYPES, PHOTO_TYPES, contributeUrl } from './contribute';
import { compareUrl } from './compare';
import { printListUrl, printPlantsUrl } from './export';
import type { Bounds } from './filter';
import { formatMetric, formatMonths, formatRange } from './format';
import { detailFeatures, featureBounds } from './map-data';
import { renderMarkdown } from './markdown';
import { fullName, nameSegments } from './names';
import { url } from './site';
import { traitLabel } from './traits';
import type { FieldNote, PlantData, PlantDerived, ProjectData, ProjectDerived, VocabValue } from './types';
import { formatZoneRange } from './zones';

export type NameParts = [string, 'i' | 'r' | 't'][];

/** A link in a detail view: `href` for the standalone page, `detail` or `atlas` for the modal. */
export interface DetailLink {
  text: string;
  href: string;
  /** An entry key the modal opens in place. */
  detail?: string;
  /** An Atlas action (`atlasParams`) the modal applies to the live Atlas. */
  atlas?: string;
  /** A plant's name as styled runs. */
  parts?: NameParts;
  /** A bloom color shown as a swatch beside the text. */
  swatch?: string;
  /** A file the link downloads, by name. */
  download?: string;
}

export interface TraitNote {
  html: string;
  author: string;
  date: string;
}

export interface TraitRow {
  trait: string;
  label: string;
  text?: string;
  links: DetailLink[];
  extra?: string;
  /** The trait rests only on a staff observation. */
  staffOnly: boolean;
  notes: TraitNote[];
}

export interface TraitGroup {
  title: string;
  rows: TraitRow[];
  bloom?: { months: number[]; colors?: string[]; label: string };
}

export interface FieldNoteView {
  topic: string;
  html: string;
  byline: string;
  project?: DetailLink;
}

export interface MapFit {
  features: ReturnType<typeof detailFeatures>;
  fit: Bounds;
  label: string;
}

export interface PlantImageView {
  src: string;
  alt: string;
  caption: string;
  license: { text: string; href?: string };
  sourceUrl?: string;
}

export interface UsedOnRow {
  project: DetailLink;
  place: string;
  quantity: number;
  when: string;
}

export interface UseTotal {
  text: string;
  link?: DetailLink;
  projects: number;
  quantity: number;
}

export interface PlantView {
  type: 'plant';
  key: string;
  name: string;
  parts: NameParts;
  form: string;
  summary: string;
  commonNames: string[];
  synonyms: string[];
  sun?: string[];
  moisture?: string[];
  kicker: DetailLink[];
  actions: DetailLink[];
  contribute: DetailLink[];
  images: PlantImageView[];
  descriptionHtml?: string;
  traits: TraitGroup[];
  usedOn?: {
    rows: UsedOnRow[];
    map?: MapFit;
    byState: UseTotal[];
    outsideNote?: string;
    byYear: UseTotal[];
    sample: string;
    compare: string;
  };
  companions: { link: DetailLink; projects: number }[];
  palettes: DetailLink[];
  relatives: DetailLink[];
  sources: { name: string; href?: string; nonCommercial: boolean; supports: string; accessed: string; citation: string }[];
  furtherReading: { title: string; url: string }[];
  fieldNotes: FieldNoteView[];
}

export interface ProjectFact {
  label: string;
  text?: string;
  links: DetailLink[];
}

/** A schedule line as the view carries it: the plant cut to what the schedule shows. */
export type ScheduleLineView = Omit<ScheduleLine, 'plant'> & { plant?: Pick<PlantData, 'form' | 'commonNames' | 'lifeCycle'> };

export interface ProjectView {
  type: 'project';
  key: string;
  name: string;
  place: string;
  projectType: string;
  summary: string;
  actions: DetailLink[];
  contribute: DetailLink[];
  descriptionHtml?: string;
  facts: ProjectFact[];
  location?: MapFit;
  schedule: ScheduleLineView[];
  listSummary: {
    rows: { label: string; text: string }[];
    byForm: { name: string; quantity: number }[];
    byLife: { name: string; quantity: number }[];
  };
  compat: Compatibility;
  compatPlants: [string, { name: string; parts?: NameParts; url: string; detail?: string }][];
  fieldNotes: FieldNoteView[];
}

export type DetailView = PlantView | ProjectView;

/** The Atlas link for an action: `/` with the action's query. */
export function atlasHref(params: string): string {
  return params ? `${url()}?${params}` : url();
}

function atlasLink(text: string, pairs: [string, string][]): DetailLink {
  const atlas = atlasParams(pairs);
  return { text, href: atlasHref(atlas), atlas };
}

const number = new Intl.NumberFormat('en-US');
const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
const percent = (x: number) => `${Math.round(x * 100)}%`;
const projectCount = (n: number) => (n === 1 ? '1 project' : `${n} projects`);
const listNames = (names: string[]) => (names.length < 3 ? names.join(' and ') : `${names.slice(0, -1).join(', ')}, and ${names.at(-1)}`);

/** The view helpers one build shares: vocabulary labels and `{ref:…}` resolution. */
function context(data: BuildData) {
  const maps = new Map<string, Map<string, string>>();
  const label = (list: string, id: string): string => {
    let m = maps.get(list);
    if (!m) {
      m = new Map(((data.library.config.vocab[list] as VocabValue[] | undefined) ?? []).map((v) => [v.id, v.label]));
      maps.set(list, m);
    }
    return m.get(id) ?? id;
  };
  const resolve = (k: string) => {
    const t = data.byKey.get(k);
    return t ? { name: t.name, url: url(`${k}/`) } : undefined;
  };
  return { label, resolve };
}

/** An entry as a link: its page, opened in place in the modal. */
function entryLink(b: BuiltEntry): DetailLink {
  const link: DetailLink = { text: b.name, href: url(`${b.key}/`), detail: b.key };
  if (b.entry.type === 'plant') link.parts = nameSegments(b.entry.data as unknown as PlantData);
  return link;
}

/** An entry's field notes: colleagues' attributed observations (docs/submissions.md). */
export function fieldNoteViews(notes: readonly FieldNote[], data: BuildData): FieldNoteView[] {
  const { label, resolve } = context(data);
  return notes.map((n) => {
    const project = n.project && data.byKey.get(n.project.ref);
    return {
      topic: `${label('fieldNoteTopic', n.topic)}${n.trait ? ` · ${traitLabel(n.trait)}` : ''}`,
      html: renderMarkdown(n.note, resolve),
      byline: `${n.author.name}, ${n.author.role}, ${n.date}${n.region ? ` · ${label('state', n.region)}` : ''}`,
      ...(project ? { project: entryLink(project) } : {}),
    };
  });
}

/** The contribution links of an entry: Add photo, Suggest an edit, Add field note where its type takes them. */
function contributeLinks(key: string): DetailLink[] {
  const type = key.split('/')[0];
  return [
    PHOTO_TYPES.includes(type) && { text: 'Add photo', href: contributeUrl({ form: 'photo', target: key }) },
    { text: 'Suggest an edit', href: contributeUrl({ form: 'edit', target: key }) },
    NOTE_TYPES.includes(type) && { text: 'Add field note', href: contributeUrl({ form: 'note', target: key }) },
  ].filter((l): l is DetailLink => Boolean(l));
}

/** A plant's detail view. */
export function plantView(key: string, data: BuildData): PlantView {
  const { label, resolve } = context(data);
  const b = data.byKey.get(key)!;
  const d = b.entry.data as unknown as PlantData;
  const dv = b.derived as unknown as PlantDerived;
  const registry = data.library.config.sources;
  const filter = (facet: string, value: string, text: string) => atlasLink(text, [[`plant.${facet}`, value]]);
  const valueLinks = (facet: string, list: string, values?: readonly string[]) => (values ?? []).map((v) => filter(facet, v, label(list, v)));

  const images = [...(d.images ?? [])].sort((x, y) => Number(Boolean(y.pinned)) - Number(Boolean(x.pinned)));
  const licenses = new Map((data.library.config.vocab.license as { id: string; label: string; url?: string }[]).map((l) => [l.id, l]));

  const staffOnly = new Set<string>();
  for (const c of d.sources) if (registry[c.source]?.kind === 'professional') for (const f of c.fields) staffOnly.add(f);
  const notesFor = (trait: string): TraitNote[] =>
    (b.entry.fieldNotes ?? [])
      .filter((n) => n.trait === trait || n.trait?.startsWith(`${trait}.`))
      .map((n) => ({ html: renderMarkdown(n.note, resolve, true), author: n.author.name, date: n.date }));

  type Row = Omit<TraitRow, 'staffOnly' | 'notes' | 'links'> & { links?: DetailLink[] };
  const groups: { title: string; rows: Row[] }[] = [
    {
      title: 'Size and habit',
      rows: [
        { trait: 'form', label: 'Form', links: valueLinks('form', 'form', [d.form]) },
        { trait: 'lifeCycle', label: 'Life cycle', links: valueLinks('lifeCycle', 'lifeCycle', d.lifeCycle ? [d.lifeCycle] : []) },
        { trait: 'foliage', label: 'Foliage', links: valueLinks('foliage', 'foliage', d.foliage ? [d.foliage] : []) },
        { trait: 'height', label: 'Height', text: d.height && `${formatRange(d.height)} (${formatMetric(d.height)})` },
        { trait: 'spread', label: 'Spread', text: d.spread && `${formatRange(d.spread)} (${formatMetric(d.spread)})` },
        { trait: 'growthRate', label: 'Growth rate', text: d.growthRate && label('growthRate', d.growthRate) },
        ...(dv.sizeClass ? [{ trait: 'sizeClass', label: 'Size class', links: [filter('sizeClass', dv.sizeClass, label('sizeClass', dv.sizeClass))] }] : []),
      ],
    },
    {
      title: 'Site',
      rows: [
        { trait: 'sun', label: 'Sun', links: valueLinks('sun', 'sun', d.sun) },
        { trait: 'moisture', label: 'Moisture', links: valueLinks('moisture', 'moisture', d.moisture) },
        { trait: 'soil.texture', label: 'Soil texture', links: valueLinks('texture', 'soilTexture', d.soil?.texture) },
        { trait: 'soil.drainage', label: 'Soil drainage', links: valueLinks('drainage', 'soilDrainage', d.soil?.drainage) },
        { trait: 'soil.ph', label: 'Soil pH', text: d.soil?.ph && formatRange(d.soil.ph, '') },
        { trait: 'hardiness', label: 'Hardiness', text: d.hardiness && `USDA ${formatZoneRange(d.hardiness)}` },
        { trait: 'waterUse', label: 'Water use', links: valueLinks('waterUse', 'waterUse', d.waterUse ? [d.waterUse] : []) },
        { trait: 'tolerates', label: 'Tolerates', links: valueLinks('tolerates', 'tolerates', d.tolerates) },
      ],
    },
    {
      title: 'Seasonal interest',
      rows: [
        { trait: 'bloom.months', label: 'Bloom period', text: formatMonths(d.bloom?.months) },
        { trait: 'bloom.colors', label: 'Bloom color', links: (d.bloom?.colors ?? []).map((c) => ({ ...filter('bloomColor', c, label('bloomColor', c)), swatch: c })) },
        { trait: 'fallColor', label: 'Fall color', links: valueLinks('fallColor', 'fallColor', d.fallColor) },
        { trait: 'fruit', label: 'Fruit', text: d.fruit },
      ],
    },
    {
      title: 'Ecology',
      rows: [
        { trait: 'nativeRange', label: 'Native status', links: dv.nativeStatus ? [filter('nativeStatus', dv.nativeStatus, label('nativeStatus', dv.nativeStatus))] : [] },
        {
          trait: 'nativeRange',
          label: 'Native to',
          links: valueLinks('nativeTo', 'state', d.nativeRange?.states),
          extra: d.nativeRange && d.nativeRange.states.length === 0 ? 'None of Washington, Oregon, and California' : undefined,
        },
        {
          trait: 'wetlandIndicator',
          label: 'Wetland indicator',
          links: Object.entries(d.wetlandIndicator ?? {}).map(([r, v]) => filter('wetland', `${r}:${v}`, `${label('wetlandRegion', r)}: ${label('wetlandRating', v)} (${v})`)),
        },
        { trait: 'wildlife', label: 'Wildlife', links: valueLinks('wildlife', 'wildlife', d.wildlife) },
      ],
    },
    { title: 'Uses', rows: [{ trait: 'uses', label: 'Uses', links: valueLinks('uses', 'uses', d.uses) }] },
  ];
  const traits: TraitGroup[] = groups
    .map((g) => ({
      title: g.title,
      rows: g.rows
        .filter((r) => r.text || r.links?.length || r.extra)
        .map((r) => ({ ...r, links: r.links ?? [], staffOnly: staffOnly.has(r.trait), notes: notesFor(r.trait) })),
      ...(g.title === 'Seasonal interest' && dv.bloomMonthList?.length
        ? { bloom: { months: dv.bloomMonthList, colors: d.bloom?.colors, label: `Bloom calendar: ${formatMonths(d.bloom?.months)}` } }
        : {}),
    }))
    .filter((g) => g.rows.length);

  // Used on: the projects listing it by ref, with the quantity listed and the year, then totals by state and year.
  const rows: UsedOnRow[] = (dv.use?.projects ?? [])
    .map((k) => {
      const p = data.byKey.get(k)!;
      const pd = p.entry.data as unknown as ProjectData;
      const pv = p.derived as unknown as ProjectDerived & { placeName: string };
      const quantity = pd.plantList.filter((i) => typeof i.plant !== 'string' && i.plant.ref === key).reduce((n, i) => n + (i.quantity ?? 0), 0);
      const year = pv.completedYear === undefined ? '' : String(pv.completedYear);
      const when = pd.status === 'proposed' ? (year ? `${year} (proposed)` : 'Proposed') : year;
      return { project: entryLink(p), place: pv.placeName, quantity, when };
    })
    .sort((x, y) => y.when.localeCompare(x.when) || x.project.text.localeCompare(y.project.text));
  let usedOn: PlantView['usedOn'];
  if (rows.length) {
    const dist = plantDistribution(key, data.projects, d);
    const outside = listNames(dist.outsideNativeRange.map((st) => label('state', st)));
    const nativeTo = d.nativeRange?.states.length ? listNames(d.nativeRange.states.map((st) => label('state', st))) : undefined;
    const features = detailFeatures(key, data.index.records);
    const fit = featureBounds(features);
    usedOn = {
      rows,
      ...(fit ? { map: { features, fit, label: `Map of the projects using ${fullName(d)}` } } : {}),
      // A state's total opens the Atlas on this species in that state.
      byState: dist.byState.map((t) => ({ text: label('state', t.id), link: atlasLink(label('state', t.id), [['species', key], ['geo.state', t.id]]), projects: t.projects, quantity: t.quantity })),
      ...(outside ? { outsideNote: `Used in ${outside}, outside its native range${nativeTo ? ` (${nativeTo})` : ', which takes in none of the three states'}.` } : {}),
      byYear: [
        ...dist.byYear.map((t) => ({ text: t.id, projects: t.projects, quantity: t.quantity })),
        ...(dist.undated.projects > 0 ? [{ text: 'No completion date', ...dist.undated }] : []),
      ],
      sample: `From ${projectCount(dist.projects)} in the library. These figures reflect the projects entered, not the region's planting as a whole.`,
      compare: compareUrl({ kind: 'plants', sides: [key, undefined] }),
    };
  }

  const sameSpecies = (o: BuiltEntry) => {
    const od = o.entry.data as unknown as PlantData;
    return o.key !== key && o.entry.type === 'plant' && od.genus === d.genus && od.species === d.species && Boolean(d.species);
  };

  return {
    type: 'plant',
    key,
    name: fullName(d),
    parts: nameSegments(d),
    form: d.form,
    summary: b.entry.summary,
    commonNames: d.commonNames,
    synonyms: d.synonyms ?? [],
    ...(d.sun ? { sun: d.sun } : {}),
    ...(d.moisture ? { moisture: d.moisture } : {}),
    kicker: [filter('form', d.form, label('form', d.form)), filter('family', d.family, d.family)],
    actions: [
      atlasLink('Filter Atlas to this species', [['species', key]]),
      { text: 'Print cut sheet', href: printPlantsUrl([key]) },
      { text: 'Entry as JSON', href: url(`data/${key}.json`), download: `${b.entry.id}.json` },
    ],
    contribute: contributeLinks(key),
    images: images.map((img) => {
      const lic = licenses.get(img.license);
      return {
        src: url(img.file),
        alt: img.alt,
        caption: `${label('imageShows', img.shows)}. ${img.credit}`,
        license: { text: lic?.label ?? img.license, ...(lic?.url ? { href: lic.url } : {}) },
        ...(img.sourceUrl ? { sourceUrl: img.sourceUrl } : {}),
      };
    }),
    ...(b.entry.description ? { descriptionHtml: renderMarkdown(b.entry.description, resolve) } : {}),
    traits,
    ...(usedOn ? { usedOn } : {}),
    companions: (dv.companions ?? []).map((c) => ({ link: entryLink(data.byKey.get(c.plant)!), projects: c.projects })),
    palettes: b.refBy
      .filter((k) => k.startsWith('palette/'))
      .map((k) => data.byKey.get(k)!)
      .sort((x, y) => x.name.localeCompare(y.name))
      .map((p) => ({ text: p.name, href: url(`${p.key}/`) })),
    relatives: data.entries.filter(sameSpecies).map(entryLink),
    sources: d.sources.map((c) => {
      const src = registry[c.source];
      return {
        name: src.name,
        ...(c.url ? { href: c.url } : {}),
        nonCommercial: src.restriction === 'non-commercial',
        supports: c.fields.map(traitLabel).join(', '),
        accessed: c.accessed,
        citation: renderCitation(src, c),
      };
    }),
    furtherReading: d.furtherReading ?? [],
    fieldNotes: fieldNoteViews(b.entry.fieldNotes ?? [], data),
  };
}

/** The Atlas filter key a project fact sets: a region under `geo.*`, anything else under `project.*`. */
const GEO_FACTS = new Set(['state', 'ecoregion']);

/** A project's detail view. */
export function projectView(key: string, data: BuildData): ProjectView {
  const { label, resolve } = context(data);
  const b = data.byKey.get(key)!;
  const d = b.entry.data as unknown as ProjectData;
  const dv = b.derived as unknown as ProjectDerived & { placeName: string };

  // Facts link the Atlas filtered by them, taken from the project's index record so each names a value the index offers.
  const record = data.index.records.find((r) => r.key === key)!;
  const facetLabel = (facet: string, id: string) => data.index.facets.find((f) => f.key === `project.${facet}`)?.values.find((v) => v.id === id)?.label ?? id;
  const links = (facet: string) =>
    (record.facets[`project.${facet}`] ?? []).map((id) => atlasLink(facetLabel(facet, id), [[GEO_FACTS.has(facet) ? `geo.${facet}` : `project.${facet}`, id]]));
  const facts: ProjectFact[] = [
    { label: 'Landscape architect', links: links('landscapeArchitect') },
    { label: 'Client', links: links('client') },
    { label: 'Type', links: links('projectType') },
    { label: 'Size', text: `${number.format(d.sizeAcres)} acres`, links: [] },
    { label: 'Construction budget', text: d.constructionBudget === undefined ? undefined : money.format(d.constructionBudget), links: [] },
    { label: 'Cost per acre', text: dv.costPerAcre === undefined ? undefined : money.format(dv.costPerAcre), links: [] },
    { label: 'Status', links: links('status') },
    { label: 'Completed', text: d.completed, links: [] },
    { label: 'Place', links: links('place') },
    { label: 'County', links: links('county') },
    { label: 'State', links: links('state') },
    { label: 'Ecoregion', links: links('ecoregion') },
  ];

  const features = detailFeatures(key, data.index.records);
  const fit = featureBounds(features);

  const lines = scheduleLines(d.plantList, data.byKey);
  const schedule: ScheduleLineView[] = lines.map((l) => {
    const ref = typeof l.item.plant === 'string' ? undefined : l.item.plant.ref;
    return l.plant
      ? { ...l, key: ref, plant: { form: l.plant.form, commonNames: l.plant.commonNames.slice(0, 1), ...(l.plant.lifeCycle ? { lifeCycle: l.plant.lifeCycle } : {}) } }
      : { ...l, add: contributeUrl({ form: 'add', type: 'plant', name: l.text }) };
  });

  const p = dv.plants;
  const mix = (rec: Record<string, number>, name: (id: string) => string) =>
    Object.entries(rec)
      .filter(([, q]) => q > 0)
      .map(([id, quantity]) => ({ name: name(id), quantity }))
      .sort((x, y) => y.quantity - x.quantity);
  const byLife: Record<string, number> = {};
  for (const l of lines) {
    const life = l.plant?.lifeCycle ?? 'unknown';
    byLife[life] = (byLife[life] ?? 0) + (l.item.quantity ?? 0);
  }
  const hasList = d.plantList.length > 0;
  const location = { site: { location: d.location }, lines: d.plantList };

  return {
    type: 'project',
    key,
    name: b.name,
    place: dv.placeName,
    projectType: d.projectType,
    summary: b.entry.summary,
    actions: [
      ...(hasList ? [atlasLink('Use plant list as reference palette', [['palette', key]])] : []),
      ...(hasList ? [{ text: 'Schedule as CSV', href: url(`data/${key}.csv`), download: `${b.entry.id}.csv` }] : []),
      ...(hasList ? [{ text: 'Print schedule', href: printListUrl({ name: b.name, ...location }) }] : []),
      { text: 'Entry as JSON', href: url(`data/${key}.json`), download: `${b.entry.id}.json` },
    ],
    contribute: contributeLinks(key),
    ...(b.entry.description ? { descriptionHtml: renderMarkdown(b.entry.description, resolve) } : {}),
    facts: facts.filter((f) => f.text || f.links.length),
    ...(fit ? { location: { features, fit, label: `Map of ${b.name}'s location` } } : {}),
    schedule,
    listSummary: {
      rows: [
        { label: 'Taxa in the library', text: String(p.taxa) },
        ...(p.unsourced > 0 ? [{ label: 'Names not in the library', text: String(p.unsourced) }] : []),
        { label: 'Total quantity', text: number.format(p.quantity) },
        { label: 'Native share', text: p.nativeShare === undefined ? 'Unknown' : `${percent(p.nativeShare)} of plants with a known range, native to ${dv.geo.state}` },
      ],
      byForm: mix(p.byForm, (id) => (id === 'unknown' ? 'Not in the library' : label('form', id))),
      byLife: mix(byLife, (id) => (id === 'unknown' ? 'Not recorded' : label('lifeCycle', id))),
    },
    compat: dv.compatibility,
    compatPlants: [...compatPlants(dv.compatibility.plants, data.byKey)].map(([k, v]) => [k, { ...v, detail: k }]),
    fieldNotes: fieldNoteViews(b.entry.fieldNotes ?? [], data),
  };
}

/** The detail view of a plant or project, or undefined for another type. */
export function detailView(key: string, data: BuildData): DetailView | undefined {
  if (key.startsWith('plant/')) return plantView(key, data);
  if (key.startsWith('project/')) return projectView(key, data);
  return undefined;
}

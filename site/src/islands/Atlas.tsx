/**
 * The Plant Atlas at `/` (`docs/site.md#atlas`): one island that loads the
 * index once and evaluates Projects and Species together from one query
 * (`lib/atlas-query.ts`), drawing the filters left, the map center, and both
 * results panels right. Below 64rem the same parts are three screens
 * (Filters, Map, List) switched by a bottom bar.
 *
 * Spatial scope is explicit only: moving the map writes `center` and `zoom`
 * to the URL (replacing the history entry) and never changes either panel.
 * State and Ecoregion are picked on the map or checked in the rail alike;
 * the Drawn area is drawn on the map or made from the frame or typed edges
 * in the rail (`docs/site.md#atlas`).
 *
 * The map draws the projects as Pins or as the Halftone field (`map`,
 * `encode`, `color` in the URL), re-binned only when the results, the
 * halftone options, or the zoom tier change (lib/halftone.ts).
 *
 * A link carrying `data-detail` (a results row, a map popover's *Open
 * details*, a link inside the modal) opens that entry in the detail modal
 * over the live Atlas, written to the URL as `detail` with its own history
 * entry (site/src/lib/detail.ts); a modified click still follows the link
 * to the standalone page. A link carrying `data-atlas` inside the modal (a
 * trait or fact value, *Filter Atlas to this species*, *Use plant list as
 * reference palette*) closes the modal and merges its action into the live
 * query (lib/atlas-query.ts `mergeAtlasParams`), with its own history entry.
 */
import { render, type ComponentType, type VNode } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import {
  atlasFacetCounts,
  effectiveProjectSort,
  mergeAtlasParams,
  parseAtlasQuery,
  projectsListing,
  queryAtlas,
  serializeAtlasQuery,
  toggleAtlasFilter,
  type AtlasQuery,
} from '../../../lib/atlas-query';
import { parseArea, serializeArea, type Ring } from '../../../lib/spatial';
import type { OverlayMeta } from '../../../lib/overlays';
import { atlasActiveChips, buildAtlasSearch, clearAllAtlasFilters, searchAtlasHits } from '../../../lib/atlas-search';
import { mapPosition, withMapPosition } from '../../../lib/filter';
import { atlasHalftoneProjects, atlasMapResults, projectFacts, projectFeatures } from '../../../lib/map-data';
import { binHalftone, cellDrillDown, cellLookup, halftoneView, OTHER, tierZoom, withHalftoneView, type HalftoneColor, type HalftoneEncode, type HalftoneView } from '../../../lib/halftone';
import { HALFTONE_KEY, type HalftoneMeta } from '../../../lib/map-style';
import { url } from '../../../lib/site';
import { detailDepth, detailFrom, detailViewUrl, entryLoader, parseDetail, withDetailDepth, withDetailFrom } from '../lib/detail';
import { DetailModal } from '../components/ui/DetailModal';
import { PlantBody, ProjectBody } from '../components/ui/DetailView';
import type { DetailView, MapFit } from '../../../lib/detail-view';
import type { LibraryIndex } from '../../../lib/types';
import { AtlasFilterRail } from '../components/ui/AtlasFilterRail';
import { AtlasDrawnArea } from '../components/ui/AtlasDrawnArea';
import { AtlasPalettePicker } from '../components/ui/AtlasPalettePicker';
import { PaletteComparison } from '../components/ui/PaletteComparison';
import { inPalette, matchProject, missingFromProject, paletteRefName } from '../../../lib/palette-match';
import { ProjectsPanel, SpeciesPanel, type PanelSplit } from '../components/ui/AtlasResults';
import { Icon } from '../components/ui/Icon';
import { CellPopover, CellTip, HalftoneLegend, type CategoryLabel } from '../components/ui/HalftoneLegend';
import { label as vocabLabel } from '../lib/vocab';
import type { HalftoneCells, MapViewProps } from './MapView';
import './atlas.css';

type Screen = 'filters' | 'map' | 'list';
type ListTab = 'projects' | 'species';

function useIndex(): { index?: LibraryIndex; error?: string } {
  const [state, setState] = useState<{ index?: LibraryIndex; error?: string }>({});
  useEffect(() => {
    fetch(url('library.json'), { cache: 'no-cache' })
      .then((r) => {
        if (!r.ok) throw new Error(`The library index didn't load (${r.status}).`);
        return r.json() as Promise<LibraryIndex>;
      })
      .then((index) => setState({ index }))
      .catch((e: Error) => setState({ error: e.message }));
  }, []);
  return state;
}

function useMapView(): ComponentType<MapViewProps> | undefined {
  const [C, setC] = useState<ComponentType<MapViewProps> | undefined>(undefined);
  useEffect(() => {
    void import('./MapView').then((m) => setC(() => m.default));
  }, []);
  return C;
}

/** The Atlas's spatial facet a selectable overlay's regions set: `geo.state` for States, `geo.ecoregion` for Ecoregions; none for others (County is post-v1.0.0). */
const SPATIAL: Record<string, { key: string; noun: string }> = {
  state: { key: 'geo.state', noun: 'State' },
  ecoregion: { key: 'geo.ecoregion', noun: 'Ecoregion' },
};
const spatialOf = (o: OverlayMeta) => SPATIAL[o.facets?.project ?? ''];

/** The halftone's inks and radii, from the map style's metadata (built from the tokens, lib/map-style.ts). */
function useHalftoneMeta(): HalftoneMeta | undefined {
  const [meta, setMeta] = useState<HalftoneMeta | undefined>(undefined);
  useEffect(() => {
    fetch(url('map/style.json'))
      .then((r) => r.json() as Promise<{ metadata?: Record<string, unknown> }>)
      .then((style) => setMeta(style.metadata?.[HALFTONE_KEY] as HalftoneMeta | undefined))
      .catch(() => {});
  }, []);
  return meta;
}

const ENCODE_LABELS: Record<HalftoneEncode, string> = { projects: 'Projects', quantity: 'Quantity' };
const COLOR_LABELS: Record<HalftoneColor, string> = { form: 'Plant form', projectType: 'Project type', species: 'Selected species', mono: 'Single ink' };

/** The map's display controls on its toolbar: Pins | Halftone, and in Halftone what dot size and ink encode. */
function MapModeControls({ view, speciesCount, onChange }: { view: HalftoneView; speciesCount: number; onChange: (change: Partial<HalftoneView>) => void }) {
  return (
    <>
      <div class="map-mode-switch" role="group" aria-label="Map display">
        {(['pins', 'halftone'] as const).map((m) => (
          <button key={m} type="button" class="map-tool" aria-pressed={view.mode === m} onClick={() => onChange({ mode: m })}>
            {m === 'pins' ? 'Pins' : 'Halftone'}
          </button>
        ))}
      </div>
      {view.mode === 'halftone' && (
        <>
          <label>
            Size
            <select value={view.encode} onChange={(e) => onChange({ encode: (e.currentTarget as HTMLSelectElement).value as HalftoneEncode })}>
              {(Object.keys(ENCODE_LABELS) as HalftoneEncode[]).map((k) => (
                <option key={k} value={k}>
                  {ENCODE_LABELS[k]}
                </option>
              ))}
            </select>
          </label>
          <label>
            Color
            <select value={view.color} onChange={(e) => onChange({ color: (e.currentTarget as HTMLSelectElement).value as HalftoneColor })}>
              {(Object.keys(COLOR_LABELS) as HalftoneColor[]).map((k) => (
                <option key={k} value={k} disabled={k === 'species' && speciesCount === 0}>
                  {COLOR_LABELS[k]}
                </option>
              ))}
            </select>
          </label>
        </>
      )}
    </>
  );
}

/** A component rendered into a detached element, for a map popup. */
function element(node: VNode): HTMLElement {
  const el = document.createElement('div');
  render(node, el);
  return el;
}

const typeLabel = (id: string) => vocabLabel('projectType', id);

function plural(n: number, one: string, many: string): string {
  return `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;
}

/** What the results depend on: everything but the map camera and other view-only parameters. */
function resultKey(q: AtlasQuery): string {
  return JSON.stringify([q.q, q.species, q.match, q.filters, q.sortProjects, q.sortSpecies, q.extra.area ?? '', q.extra.palette ?? '', q.extra.paletteMin ?? '', q.extra.paletteMode ?? '', q.extra.paletteCultivars ?? '']);
}

export default function Atlas() {
  const { index, error } = useIndex();
  const MapView = useMapView();
  const halftoneMeta = useHalftoneMeta();
  const [query, setQuery] = useState<AtlasQuery>(() => parseAtlasQuery(typeof location === 'undefined' ? '' : location.search));
  const [position] = useState(() => mapPosition(query));
  const [overlays] = useState(() => (query.extra.overlays ?? '').split(',').filter(Boolean));
  const [screen, setScreen] = useState<Screen>('map');
  const [listTab, setListTab] = useState<ListTab>('projects');
  const [split, setSplit] = useState<PanelSplit>('even');
  const [filtersCollapsed, setFiltersCollapsed] = useState(false);
  const [hoverProject, setHoverProject] = useState<string | undefined>(undefined);
  const [hoverSpecies, setHoverSpecies] = useState<string | undefined>(undefined);
  const [pinHover, setPinHover] = useState<string | undefined>(undefined);
  const [frame, setFrame] = useState<[number, number, number, number] | undefined>(undefined);
  const [drawRequest, setDrawRequest] = useState(0);
  const [mapStatus, setMapStatus] = useState('');
  // The halftone re-bins only when the zoom crosses a tier, never on every move.
  const [tier, setTier] = useState(() => tierZoom(mapPosition(query)?.zoom ?? 5));
  const pushNext = useRef(false);
  const opened = useRef(false);
  // The detail modal: what opened it, and whether a close is under way.
  const opener = useRef<HTMLElement | null>(null);
  const closing = useRef(false);
  // An Atlas action from inside the modal, applied once the close has landed on the Atlas entry.
  const pendingAction = useRef<string | undefined>(undefined);
  const loader = useMemo(() => entryLoader<DetailView>(undefined, detailViewUrl), []);
  const detailKey = parseDetail(query.extra.detail);
  // After a step inside the modal, the entry it came from (its Back link).
  const [from, setFrom] = useState<string | undefined>(() => (typeof history === 'undefined' ? undefined : detailFrom(history.state)));

  useEffect(() => {
    const fallback = document.getElementById('atlas-fallback');
    if (fallback && index) fallback.hidden = true;
  }, [index]);

  useEffect(() => {
    const onPop = () => {
      closing.current = false;
      setFrom(detailFrom(history.state));
      const landed = parseAtlasQuery(location.search);
      const action = pendingAction.current;
      pendingAction.current = undefined;
      if (action && !parseDetail(landed.extra.detail)) {
        // The action is a step of its own: Back returns to the Atlas as it was before it.
        pushNext.current = true;
        setQuery(mergeAtlasParams(landed, action));
      } else setQuery(landed);
    };
    addEventListener('popstate', onPop);
    return () => removeEventListener('popstate', onPop);
  }, []);

  // A URL that opens with a modal gets the Atlas entry under it, so Back or Close reveals the Atlas rather than leaving it.
  useEffect(() => {
    if (!detailKey || detailDepth(history.state) > 0) return;
    const withDetail = `${location.pathname}${location.search}${location.hash}`;
    const atlas = { ...query, extra: { ...query.extra } };
    delete atlas.extra.detail;
    history.replaceState(withDetailDepth(history.state, 0), '', `${location.pathname}${serializeAtlasQuery(atlas)}${location.hash}`);
    history.pushState(withDetailDepth(history.state, 1), '', withDetail);
  }, []);

  // Filters and the modal push a history entry; typing search and moving the map replace it.
  useEffect(() => {
    const next = `${location.pathname}${serializeAtlasQuery(query)}${location.hash}`;
    if (next === `${location.pathname}${location.search}${location.hash}`) return;
    if (pushNext.current) {
      // An entry with the modal open is one deeper than the one it leaves (a row, a search pick, or a step inside the modal).
      const was = parseDetail(new URLSearchParams(location.search).get('detail'));
      const depth = parseDetail(query.extra.detail) ? (was ? detailDepth(history.state) : 0) + 1 : 0;
      const stepFrom = depth > 1 ? was : undefined;
      history.pushState(withDetailFrom(withDetailDepth(history.state, depth), stepFrom), '', next);
      setFrom(stepFrom);
    } else history.replaceState(history.state, '', next);
    pushNext.current = false;
  }, [query]);

  const update = (next: AtlasQuery, push = true) => {
    // A modal opened by something other than a link (a search pick) returns focus to what had it.
    if (!detailKey && parseDetail(next.extra.detail) && !opener.current) opener.current = document.activeElement as HTMLElement | null;
    pushNext.current = push;
    setQuery(next);
  };

  /** Open an entry in the modal, or step to it inside an open one; each is a history entry one deeper. */
  const openDetail = (key: string, from?: HTMLElement) => {
    if (key === detailKey) return;
    if (!detailKey) opener.current = from ?? null;
    update({ ...query, extra: { ...query.extra, detail: key } });
  };

  /**
   * Close the modal by going back past every entry it pushed, so Close and
   * Back agree; with an Atlas action, apply it to the Atlas the close lands on.
   */
  const closeDetail = (action?: string) => {
    if (!detailKey || closing.current) return;
    const depth = detailDepth(history.state);
    if (depth > 0) {
      closing.current = true;
      pendingAction.current = action;
      history.go(-depth);
      return;
    }
    const extra = { ...query.extra };
    delete extra.detail;
    if (action) update(mergeAtlasParams({ ...query, extra }, action));
    else update({ ...query, extra }, false);
  };

  /** A plain click on a `data-detail` link opens the modal; a modified or middle click follows the link. */
  const onDetailClick = (e: MouseEvent) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const action = (e.target as Element | null)?.closest?.('a[data-atlas]') as HTMLAnchorElement | null;
    if (action?.dataset.atlas) {
      e.preventDefault();
      if (detailKey) closeDetail(action.dataset.atlas);
      else update(mergeAtlasParams(query, action.dataset.atlas));
      return;
    }
    const link = (e.target as Element | null)?.closest?.('a[data-detail]') as HTMLAnchorElement | null;
    const key = parseDetail(link?.dataset.detail);
    if (!link || !key) return;
    e.preventDefault();
    openDetail(key, link);
  };

  /** Focus after the modal closes: what opened it, else the map (a popover's link goes with its popover). */
  const returnFocus = () => {
    const el = opener.current;
    opener.current = null;
    if (el?.isConnected) return el;
    return document.querySelector<HTMLElement>('.atlas-map .maplibregl-canvas');
  };

  const searcher = useMemo(() => (index ? buildAtlasSearch(index) : undefined), [index]);
  const hits = useMemo(() => (searcher ? searchAtlasHits(searcher, query.q) : null), [searcher, query.q]);
  const key = resultKey(query);
  const result = useMemo(() => (index ? queryAtlas(index, query, { searchHits: hits }) : undefined), [index, key, hits]);
  const counts = useMemo(() => (index ? atlasFacetCounts(index, query, { searchHits: hits }) : {}), [index, key, hits]);
  const drawn = useMemo(() => (index && result ? projectFeatures(index.records, atlasMapResults(result)) : undefined), [index, result]);
  const speciesCount = query.species.length;
  const view = halftoneView(query.extra, result?.plantFilterActive ?? false, speciesCount);
  const halftoneProjects = useMemo(() => (result ? atlasHalftoneProjects(result) : []), [result]);
  const speciesKey = query.species.join(',');
  const halftone = useMemo(() => {
    if (view.mode !== 'halftone' || !halftoneMeta) return undefined;
    return binHalftone(halftoneProjects, {
      zoom: tier,
      encode: view.encode,
      color: view.color,
      inks: view.color === 'form' ? halftoneMeta.inks.form : view.color === 'projectType' ? halftoneMeta.inks.projectType : undefined,
      species: query.species,
      speciesInks: halftoneMeta.species,
      neutral: halftoneMeta.neutral,
      radii: halftoneMeta.radii,
    });
    // speciesKey stands for query.species.
  }, [halftoneProjects, halftoneMeta, view.mode, view.encode, view.color, tier, speciesKey]);
  const records = useMemo(() => new Map((index?.records ?? []).map((r) => [r.key, r])), [index]);
  const plantByKey = useMemo(() => new Map((index?.records ?? []).filter((r) => r.type === 'plant').map((r) => [r.key, r])), [index]);
  const reference = result?.palette?.reference;
  const anchorKey = result?.palette?.anchor?.record.card.location ? result.palette.anchor.record.key : undefined;
  const selected = useMemo(() => (anchorKey ? [anchorKey] : []), [anchorKey]);
  // A halftone category's label: a form or project type from the vocabulary, a species by its common name, or Other.
  const categoryLabel = useMemo<CategoryLabel>(() => {
    return (id) => {
      if (id === OTHER) return 'Other';
      if (view.color === 'form') return vocabLabel('form', id);
      if (view.color === 'projectType') return typeLabel(id);
      const r = records.get(id);
      return (typeof r?.card.commonName === 'string' && r.card.commonName) || r?.name || id;
    };
  }, [view.color, records]);
  const cells = useMemo<HalftoneCells | undefined>(() => {
    if (!halftone || !result) return undefined;
    const lookup = cellLookup(halftone);
    const byId = new Map(halftone.cells.map((c) => [c.id, c]));
    const matched = new Map(result.plantFilterActive ? result.projects.map((p) => [p.record.key, p.matchedQuantity]) : []);
    const locate = (key: string) => records.get(key)?.card.location as [number, number] | undefined;
    return {
      at: (lon, lat) => lookup(lon, lat)?.id,
      tip: (id) => element(<CellTip cell={byId.get(id)!} label={categoryLabel} />),
      click: (id) => {
        const cell = byId.get(id)!;
        const next = cellDrillDown(cell, locate, halftone.legend.tierZoom);
        if (next.action === 'zoom') return next;
        const projects = cell.projects
          .map((key) => {
            const r = records.get(key);
            return { key, name: r?.name ?? key, url: r?.url ?? '', facts: projectFacts(r, { quantity: matched.get(key) }, typeLabel).join(' · ') };
          })
          .sort((a, b) => a.name.localeCompare(b.name));
        return element(<CellPopover cell={cell} label={categoryLabel} projects={projects} />);
      },
    };
  }, [halftone, result, records, categoryLabel]);
  // With exactly one species in the Species panel under a plant filter, its native states tint the map under the marks (D48).
  const native = result?.plantFilterActive && result.species.length === 1 ? ((result.species[0].record.facets['plant.nativeTo'] as string[] | undefined) ?? []) : undefined;
  const nativeKey = native?.join(',');
  const nativeStates = useMemo(() => native, [nativeKey]);
  const areaValue = query.extra.area ?? '';
  const area = useMemo(() => parseArea(areaValue), [areaValue]);
  // The map reads picked regions under the overlays' own facets (`project.state`); the Atlas holds them as `geo.*`.
  const geoKey = JSON.stringify([query.filters['geo.state'], query.filters['geo.ecoregion']]);
  const mapFilters = useMemo(() => {
    const f: Record<string, string[]> = {};
    for (const [facet, { key }] of Object.entries(SPATIAL)) if (query.filters[key]?.length) f[`project.${facet}`] = query.filters[key];
    return f;
  }, [geoKey]);
  useEffect(() => {
    if (!mapStatus) return;
    const t = setTimeout(() => setMapStatus(''), 4000);
    return () => clearTimeout(t);
  }, [mapStatus]);
  const highlight = useMemo(() => {
    if (!result) return [];
    if (hoverSpecies) return projectsListing(result.projects, hoverSpecies);
    return hoverProject ? [hoverProject] : [];
  }, [result, hoverProject, hoverSpecies]);

  if (error) return <p class="atlas-message">{error} The list below still shows every project and species.</p>;
  if (!index || !result || !searcher) return <p class="atlas-message" aria-live="polite">Loading the atlas…</p>;

  const chips = atlasActiveChips(index, query);
  const nFilters = chips.length;
  const nProjects = result.projects.length;
  const nSpecies = result.usedSpeciesCount;
  const summary = `${plural(nProjects, 'project', 'projects')} · ${plural(nSpecies, 'species', 'species')}`;
  const clear = () => update(clearAllAtlasFilters(query));
  const setArea = (ring: Ring | undefined) => {
    const extra = { ...query.extra };
    const value = ring ? serializeArea(ring) : '';
    if (value) extra.area = value;
    else delete extra.area;
    update({ ...query, extra });
  };
  const pick = (o: OverlayMeta, id: string) => {
    const s = spatialOf(o);
    if (!s) return;
    const selected = query.filters[s.key]?.includes(id);
    const has = index.facets.find((f) => f.key === `project.${o.facets!.project}`)?.values.some((v) => v.id === id);
    if (!selected && !has) return setMapStatus('No projects in this region.');
    update(toggleAtlasFilter(query, s.key, id));
  };
  const regionName = (o: OverlayMeta, id: string) => index.facets.find((f) => f.key === `project.${o.facets?.project}`)?.values.find((v) => v.id === id)?.label;

  return (
    <div
      class="atlas"
      data-screen={screen}
      data-list={listTab}
      data-split={split}
      data-filters={filtersCollapsed ? 'collapsed' : 'open'}
      onClick={onDetailClick}
    >
      <p class="visually-hidden" aria-live="polite">
        {summary}
      </p>
      <aside class="atlas-filters atlas-screen" data-screen-id="filters" aria-labelledby="atlas-filters-heading">
        <div class="atlas-filters-head">
          <h2 id="atlas-filters-heading" class="label">
            Filters
          </h2>
          <button type="button" class="atlas-collapse link-button" aria-expanded="true" aria-controls="atlas-filters-body" onClick={() => setFiltersCollapsed(true)}>
            Hide filters
          </button>
        </div>
        <div id="atlas-filters-body" class="atlas-filters-body">
          <AtlasFilterRail
            index={index}
            searcher={searcher}
            query={query}
            counts={counts}
            onQueryChange={update}
            slots={{
              'slot:drawn-area': (
                <AtlasDrawnArea
                  area={area}
                  frame={frame}
                  canDraw={frame !== undefined}
                  onDraw={() => {
                    setScreen('map');
                    setDrawRequest((n) => n + 1);
                  }}
                  onArea={setArea}
                />
              ),
              'section:palette': (
                <AtlasPalettePicker index={index} query={query} reference={reference} onQueryChange={(next) => update(next)} />
              ),
            }}
          />
        </div>
        <div class="atlas-filters-bar">
          <p class="atlas-filters-summary">{summary}</p>
          <button type="button" class="atlas-bar-button" onClick={() => setScreen('map')}>
            Map
          </button>
          <button type="button" class="atlas-bar-button" onClick={() => setScreen('list')}>
            List
          </button>
        </div>
      </aside>
      {filtersCollapsed && (
        <button type="button" class="atlas-filters-tab" aria-expanded="false" aria-controls="atlas-filters-body" onClick={() => setFiltersCollapsed(false)}>
          <Icon name="filter" />
          <span>Filters{nFilters ? ` (${nFilters})` : ''}</span>
        </button>
      )}
      <section class="atlas-map atlas-screen" data-screen-id="map" aria-label="Map">
        {MapView ? (
          <MapView
            label="Map of the matching projects"
            index={index}
            features={drawn}
            palettes={false}
            selected={selected}
            position={position}
            overlays={overlays}
            onOverlays={(ids) => {
              // Overlays are a view setting, like the camera: they replace the history entry.
              pushNext.current = false;
              setQuery((q) => {
                const extra = { ...q.extra };
                if (ids.length) extra.overlays = [...ids].sort().join(',');
                else delete extra.overlays;
                return { ...q, extra };
              });
            }}
            fill
            popup="concise"
            highlight={highlight}
            onHover={setPinHover}
            filters={mapFilters}
            onPick={pick}
            canPick={(o) => Boolean(spatialOf(o))}
            pickNoun={(o) => spatialOf(o)?.noun ?? o.label}
            regionLabel={regionName}
            area={area}
            onArea={setArea}
            drawRequest={drawRequest}
            mode={view.mode}
            halftone={halftone?.features}
            cells={cells}
            legend={view.mode === 'halftone' && halftone ? <HalftoneLegend legend={halftone.legend} label={categoryLabel} /> : undefined}
            nativeStates={nativeStates}
            tools={
              <MapModeControls
                view={view}
                speciesCount={speciesCount}
                onChange={(change) => {
                  // The display is a view setting, like the camera and overlays: it replaces the history entry.
                  pushNext.current = false;
                  setQuery((q) => ({ ...q, extra: withHalftoneView(q.extra, change, result.plantFilterActive, q.species.length) }));
                }}
              />
            }
            unsupportedNote="This browser can't draw the map (it needs WebGL). The filters and both results panels still work; filter by place with State and Ecoregion under Spatial."
            onMove={(pos, bounds) => {
              setFrame(bounds);
              setTier(tierZoom(pos.zoom));
              // The first report is the opening view; only a move the reader makes goes into the URL.
              if (opened.current) {
                pushNext.current = false;
                setQuery((q) => withMapPosition(q, pos));
              }
              opened.current = true;
            }}
          />
        ) : (
          <p class="atlas-message" aria-live="polite">
            Loading the map…
          </p>
        )}
        <p class="atlas-map-status" role="status">
          {mapStatus}
        </p>
      </section>
      <div class="atlas-results atlas-screen" data-screen-id="list">
        <div class="atlas-list-switch" role="group" aria-label="Results list">
          <button type="button" aria-pressed={listTab === 'projects'} onClick={() => setListTab('projects')}>
            Projects ({nProjects.toLocaleString('en-US')})
          </button>
          <button type="button" aria-pressed={listTab === 'species'} onClick={() => setListTab('species')}>
            Species ({nSpecies.toLocaleString('en-US')})
          </button>
        </div>
        <ProjectsPanel
          rows={result.projects}
          plantFilterActive={result.plantFilterActive}
          sort={effectiveProjectSort(query)}
          onSort={(sortProjects) => update({ ...query, sortProjects })}
          palette={result.palette}
          split={split}
          onSplit={setSplit}
          hovered={pinHover}
          onHover={setHoverProject}
          onClear={clear}
          hasFilters={nFilters > 0}
        />
        <SpeciesPanel
          rows={result.species}
          usedCount={nSpecies}
          sort={query.sortSpecies}
          onSort={(sortSpecies) => update({ ...query, sortSpecies })}
          split={split}
          onSplit={setSplit}
          onHover={setHoverSpecies}
        />
      </div>
      {detailKey && (
        <DetailModal
          detailKey={detailKey}
          record={records.get(detailKey)}
          loader={loader}
          onClose={() => closeDetail()}
          back={from && from !== detailKey ? { name: records.get(from)?.name ?? from, onBack: () => history.back() } : undefined}
          returnFocus={returnFocus}
        >
          {(view) => {
            const fit: MapFit | undefined = view.type === 'plant' ? view.usedOn?.map : view.location;
            const map = MapView && fit ? <MapView compact features={fit.features} fit={fit.fit} layerList={false} label={fit.label} /> : undefined;
            if (view.type === 'plant') return <PlantBody view={view} map={map} />;
            // While a reference palette is active, the project is compared with it above its schedule.
            const project = records.get(detailKey);
            if (!reference || !project) return <ProjectBody view={view} map={map} />;
            const comparison = (
              <PaletteComparison
                name={paletteRefName(reference.settings.ref, records)}
                match={matchProject(project, reference, plantByKey)}
                mode={reference.settings.mode}
                missing={missingFromProject(project, reference, plantByKey).map((k) => plantByKey.get(k)!)}
              />
            );
            return <ProjectBody view={view} map={map} comparison={comparison} inPalette={(k) => inPalette(k, reference, plantByKey)} />;
          }}
        </DetailModal>
      )}
      <nav class="atlas-bottom-bar" aria-label="Atlas screens">
        {(['filters', 'map', 'list'] as const).map((s) => (
          <button key={s} type="button" aria-current={screen === s ? 'page' : undefined} onClick={() => setScreen(s)}>
            <span>{s === 'filters' ? 'Filters' : s === 'map' ? 'Map' : 'List'}</span>
            {s === 'filters' && nFilters > 0 && <span class="atlas-badge" aria-label={`${nFilters} active`}>{nFilters}</span>}
            {s === 'list' && <span class="atlas-badge" aria-label={summary}>{`${nProjects}/${nSpecies}`}</span>}
          </button>
        ))}
      </nav>
    </div>
  );
}

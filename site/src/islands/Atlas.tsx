/**
 * The Plant Atlas at `/` (`docs/site.md#atlas`): one island that loads the
 * index once and evaluates Projects and Species together from one query
 * (`lib/atlas-query.ts`), drawing the filters left, the map center, and both
 * results panels right. Below 64rem the same parts are three screens
 * (Filters, Map, List) switched by a bottom bar.
 *
 * Spatial scope is explicit only: moving the map writes `center` and `zoom`
 * to the URL (replacing the history entry) and never changes either panel.
 */
import type { ComponentType } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import {
  atlasFacetCounts,
  parseAtlasQuery,
  projectsListing,
  queryAtlas,
  serializeAtlasQuery,
  type AtlasQuery,
} from '../../../lib/atlas-query';
import { atlasActiveChips, buildAtlasSearch, clearAllAtlasFilters, searchAtlasHits } from '../../../lib/atlas-search';
import { mapPosition, withMapPosition } from '../../../lib/filter';
import { atlasMapResults, projectFeatures } from '../../../lib/map-data';
import { url } from '../../../lib/site';
import type { LibraryIndex } from '../../../lib/types';
import { AtlasFilterRail } from '../components/ui/AtlasFilterRail';
import { ProjectsPanel, SpeciesPanel, type PanelSplit } from '../components/ui/AtlasResults';
import { Icon } from '../components/ui/Icon';
import type { MapViewProps } from './MapView';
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

function plural(n: number, one: string, many: string): string {
  return `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;
}

/** What the results depend on: everything but the map camera and other view-only parameters. */
function resultKey(q: AtlasQuery): string {
  return JSON.stringify([q.q, q.species, q.match, q.filters, q.sortProjects, q.sortSpecies, q.extra.area ?? '', q.extra.palette ?? '']);
}

export default function Atlas() {
  const { index, error } = useIndex();
  const MapView = useMapView();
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
  const pushNext = useRef(false);
  const opened = useRef(false);

  useEffect(() => {
    const fallback = document.getElementById('atlas-fallback');
    if (fallback && index) fallback.hidden = true;
  }, [index]);

  useEffect(() => {
    const onPop = () => setQuery(parseAtlasQuery(location.search));
    addEventListener('popstate', onPop);
    return () => removeEventListener('popstate', onPop);
  }, []);

  // Filters push a history entry; typing search and moving the map replace it.
  useEffect(() => {
    const next = `${location.pathname}${serializeAtlasQuery(query)}${location.hash}`;
    if (next === `${location.pathname}${location.search}${location.hash}`) return;
    if (pushNext.current) history.pushState(null, '', next);
    else history.replaceState(null, '', next);
    pushNext.current = false;
  }, [query]);

  const update = (next: AtlasQuery, push = true) => {
    pushNext.current = push;
    setQuery(next);
  };

  const searcher = useMemo(() => (index ? buildAtlasSearch(index) : undefined), [index]);
  const hits = useMemo(() => (searcher ? searchAtlasHits(searcher, query.q) : null), [searcher, query.q]);
  const key = resultKey(query);
  const result = useMemo(() => (index ? queryAtlas(index, query, { searchHits: hits }) : undefined), [index, key, hits]);
  const counts = useMemo(() => (index ? atlasFacetCounts(index, query, { searchHits: hits }) : {}), [index, key, hits]);
  const drawn = useMemo(() => (index && result ? projectFeatures(index.records, atlasMapResults(result)) : undefined), [index, result]);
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

  return (
    <div
      class="atlas"
      data-screen={screen}
      data-list={listTab}
      data-split={split}
      data-filters={filtersCollapsed ? 'collapsed' : 'open'}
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
          <AtlasFilterRail index={index} searcher={searcher} query={query} counts={counts} onQueryChange={update} />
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
            palettes={{ type: 'FeatureCollection', features: [] }}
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
            unsupportedNote="This browser can't draw the map (it needs WebGL). The filters and both results panels still work; filter by place with State and Ecoregion under Spatial."
            onMove={(pos) => {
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
          sort={query.sortProjects}
          onSort={(sortProjects) => update({ ...query, sortProjects })}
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

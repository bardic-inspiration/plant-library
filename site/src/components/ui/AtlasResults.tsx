/**
 * The Plant Atlas results panels (`docs/site.md#atlas`): Projects and Species,
 * each with a sticky header (label, live count, sort, height toggle) and its
 * own scroll. Rows carry factual figures only, and render progressively so
 * 500+ rows stay light.
 */
import { useState } from 'preact/hooks';
import type { AtlasProjectRow, AtlasSpeciesRow, ProjectSortId, SpeciesSortId } from '../../../../lib/atlas-query';
import { label } from '../../lib/vocab';
import { FormBadge } from './Badge';
import { PlantName } from './PlantName';

/** Rows drawn before *Show all*. */
export const ROW_SLICE = 100;

export type PanelSplit = 'even' | 'projects' | 'species';

const PROJECT_SORT_LABELS: Record<ProjectSortId, string> = {
  name: 'Name A–Z',
  matchedQuantity: 'Matching quantity',
  paletteMatch: 'Palette match',
  size: 'Size',
  completed: 'Completed year',
  taxa: 'Plant taxa count',
};

const SPECIES_SORT_LABELS: Record<SpeciesSortId, string> = {
  projects: 'Most projects',
  quantity: 'Total quantity',
  name: 'Botanical name',
  common: 'Common name',
  height: 'Height',
};

function plural(n: number, one: string, many: string): string {
  return `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;
}

/** "4.2 ac" */
function acres(n: unknown): string | undefined {
  return typeof n === 'number' && Number.isFinite(n) ? `${Number(n.toFixed(1))} ac` : undefined;
}

interface PanelHeadProps {
  id: string;
  title: string;
  count: number;
  countLabel: string;
  sort: string;
  sorts: [string, string][];
  onSort: (id: string) => void;
  expanded: boolean;
  onExpand: () => void;
}

function PanelHead({ id, title, count, countLabel, sort, sorts, onSort, expanded, onExpand }: PanelHeadProps) {
  return (
    <header class="atlas-panel-head">
      <h2 id={`${id}-heading`} class="atlas-panel-title">
        {title} <span class="atlas-panel-count" aria-label={countLabel}>({count.toLocaleString('en-US')})</span>
      </h2>
      <label class="atlas-sort">
        <span class="visually-hidden">Sort {title.toLowerCase()} by</span>
        <select value={sort} onChange={(e) => onSort((e.currentTarget as HTMLSelectElement).value)}>
          {sorts.map(([value, text]) => (
            <option key={value} value={value}>
              {text}
            </option>
          ))}
        </select>
      </label>
      <button type="button" class="atlas-split-toggle" aria-pressed={expanded} onClick={onExpand}>
        <span class="visually-hidden">{expanded ? `Show both panels evenly` : `Expand ${title}`}</span>
        <span aria-hidden="true">↕</span>
      </button>
    </header>
  );
}

function ShowAll({ shown, total, onShowAll, noun }: { shown: number; total: number; onShowAll: () => void; noun: string }) {
  if (shown >= total) return null;
  return (
    <button type="button" class="atlas-show-all link-button" onClick={onShowAll}>
      Show all {total.toLocaleString('en-US')} {noun}
    </button>
  );
}

export interface ProjectsPanelProps {
  rows: AtlasProjectRow[];
  plantFilterActive: boolean;
  sort: ProjectSortId;
  onSort: (id: ProjectSortId) => void;
  split: PanelSplit;
  onSplit: (s: PanelSplit) => void;
  hovered?: string;
  onHover: (key: string | undefined) => void;
  onClear: () => void;
  hasFilters: boolean;
}

export function ProjectsPanel({ rows, plantFilterActive, sort, onSort, split, onSplit, hovered, onHover, onClear, hasFilters }: ProjectsPanelProps) {
  const [all, setAll] = useState(false);
  const shown = all ? rows : rows.slice(0, ROW_SLICE);
  const sortIds: ProjectSortId[] = ['name', ...(plantFilterActive || sort === 'matchedQuantity' ? (['matchedQuantity'] as const) : []), 'size', 'completed', 'taxa'];
  if (sort === 'paletteMatch') sortIds.splice(1, 0, 'paletteMatch');
  return (
    <section class="atlas-panel atlas-panel-projects" aria-labelledby="atlas-projects-heading">
      <PanelHead
        id="atlas-projects"
        title="Projects"
        count={rows.length}
        countLabel={plural(rows.length, 'project', 'projects')}
        sort={sort}
        sorts={sortIds.map((id) => [id, PROJECT_SORT_LABELS[id]])}
        onSort={(id) => onSort(id as ProjectSortId)}
        expanded={split === 'projects'}
        onExpand={() => onSplit(split === 'projects' ? 'even' : 'projects')}
      />
      <div class="atlas-panel-body">
        {rows.length === 0 ? (
          <div class="atlas-empty">
            <p>No projects match these filters.</p>
            {hasFilters && (
              <button type="button" class="atlas-empty-clear" onClick={onClear}>
                Clear filters
              </button>
            )}
          </div>
        ) : (
          <>
            <ul role="list" class="atlas-rows">
              {shown.map((row) => (
                <ProjectRow key={row.record.key} row={row} plantFilterActive={plantFilterActive} hovered={hovered === row.record.key} onHover={onHover} />
              ))}
            </ul>
            <ShowAll shown={shown.length} total={rows.length} onShowAll={() => setAll(true)} noun="projects" />
          </>
        )}
      </div>
    </section>
  );
}

function ProjectRow({ row, plantFilterActive, hovered, onHover }: { row: AtlasProjectRow; plantFilterActive: boolean; hovered: boolean; onHover: (key: string | undefined) => void }) {
  const r = row.record;
  const type = typeof r.card.projectType === 'string' ? r.card.projectType : '';
  const proposed = r.card.status === 'proposed';
  const facts = [r.card.place, r.card.client, acres(r.card.sizeAcres)].filter((x): x is string => typeof x === 'string' && x !== '');
  const enter = () => onHover(r.key);
  const leave = () => onHover(undefined);
  return (
    <li class="atlas-row atlas-row-project" data-hovered={hovered || undefined} data-key={r.key} onMouseEnter={enter} onMouseLeave={leave} onFocusIn={enter} onFocusOut={leave}>
      <a class="atlas-row-name" href={r.url} data-detail={r.key}>
        {r.name}
      </a>
      {type && (
        <span class="atlas-row-type" data-project-type={type}>
          <span class={proposed ? 'atlas-type-dot atlas-type-dot-proposed' : 'atlas-type-dot'} aria-hidden="true" />
          {label('projectType', type)}
          {proposed && ' (proposed)'}
        </span>
      )}
      {facts.length > 0 && <span class="atlas-row-facts">{facts.join(' · ')}</span>}
      {plantFilterActive && (
        <span class="atlas-row-figure">
          {row.matchedSpecies.toLocaleString('en-US')} matched · {plural(row.matchedQuantity, 'plant', 'plants')}
        </span>
      )}
    </li>
  );
}

export interface SpeciesPanelProps {
  rows: AtlasSpeciesRow[];
  usedCount: number;
  sort: SpeciesSortId;
  onSort: (id: SpeciesSortId) => void;
  split: PanelSplit;
  onSplit: (s: PanelSplit) => void;
  onHover: (key: string | undefined) => void;
}

export function SpeciesPanel({ rows, usedCount, sort, onSort, split, onSplit, onHover }: SpeciesPanelProps) {
  const [all, setAll] = useState(false);
  const shown = all ? rows : rows.slice(0, ROW_SLICE);
  const unused = rows.length - usedCount;
  return (
    <section class="atlas-panel atlas-panel-species" aria-labelledby="atlas-species-heading">
      <PanelHead
        id="atlas-species"
        title="Species"
        count={usedCount}
        countLabel={`${plural(usedCount, 'species', 'species')} used${unused ? `, ${unused.toLocaleString('en-US')} more unused` : ''}`}
        sort={sort}
        sorts={(Object.keys(SPECIES_SORT_LABELS) as SpeciesSortId[]).map((id) => [id, SPECIES_SORT_LABELS[id]])}
        onSort={(id) => onSort(id as SpeciesSortId)}
        expanded={split === 'species'}
        onExpand={() => onSplit(split === 'species' ? 'even' : 'species')}
      />
      <div class="atlas-panel-body">
        {rows.length === 0 ? (
          <div class="atlas-empty">
            <p>No species match these filters.</p>
          </div>
        ) : (
          <>
            <ul role="list" class="atlas-rows">
              {shown.map((row, i) => (
                <SpeciesRow key={row.record.key} row={row} first={row.unused && (i === 0 || !shown[i - 1].unused)} onHover={onHover} />
              ))}
            </ul>
            <ShowAll shown={shown.length} total={rows.length} onShowAll={() => setAll(true)} noun="species" />
          </>
        )}
      </div>
    </section>
  );
}

function SpeciesRow({ row, first, onHover }: { row: AtlasSpeciesRow; first: boolean; onHover: (key: string | undefined) => void }) {
  const r = row.record;
  const common = typeof r.card.commonName === 'string' && r.card.commonName ? r.card.commonName : undefined;
  const form = typeof r.card.form === 'string' ? r.card.form : undefined;
  const enter = () => onHover(r.key);
  const leave = () => onHover(undefined);
  return (
    <li
      class={row.unused ? 'atlas-row atlas-row-species atlas-row-unused' : 'atlas-row atlas-row-species'}
      data-first-unused={first || undefined}
      data-key={r.key}
      onMouseEnter={enter}
      onMouseLeave={leave}
      onFocusIn={enter}
      onFocusOut={leave}
    >
      <a class="atlas-row-name" href={r.url} data-detail={r.key}>
        {common && <span class="atlas-row-common">{common}</span>}
        <span class="atlas-row-botanical">
          <PlantName parts={r.nameParts} fallback={r.name} />
        </span>
      </a>
      {form && <FormBadge form={form} />}
      <span class="atlas-row-figure">
        {plural(row.projects, 'project', 'projects')} · {plural(row.quantity, 'plant', 'plants')}
      </span>
    </li>
  );
}

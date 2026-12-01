/**
 * The Halftone field's legend and its cell readouts (`docs/map.md#halftone-legend-and-cells`):
 *
 * - `HalftoneLegend`, the white box in the map's bottom corner: the
 *   graduated dot scale with exact counts, the color key of the categories
 *   in the field (each a swatch and a text label, never color alone), the
 *   sample-size line, and the outlier note when the scale is capped.
 * - `CellTip`, the hover table of a cell: its projects and its breakdown by
 *   color category.
 * - `CellPopover`, the click popover listing a cell's projects, each linking
 *   its page, which the Atlas opens in its Project modal (`data-detail`).
 *
 * Inks are token names (`--p-green`), drawn as `var(...)`.
 */
import { useState } from 'preact/hooks';
import { cellBreakdown, legendCapNote, legendSampleLabels, legendSampleLine, rowLabel, MONO, type HalftoneCell, type HalftoneLegend as Legend } from '../../../../lib/halftone';
import './halftone.css';

const ink = (token: string) => ({ background: `var(${token})` });

export type CategoryLabel = (category: string) => string;

/** Open on a wide screen; on a phone it starts closed, so it doesn't cover the map. */
const wide = () => typeof matchMedia === 'undefined' || matchMedia('(min-width: 64rem)').matches;

export function HalftoneLegend({ legend, label, open: given }: { legend: Legend; label: CategoryLabel; open?: boolean }) {
  const [open] = useState(() => given ?? wide());
  const samples = legendSampleLabels(legend);
  const cap = legendCapNote(legend);
  const radius = Math.max(0, ...legend.samples.map((s) => s.radius));
  return (
    <details class="halftone-legend" open={open}>
      <summary>Legend</summary>
      <div class="halftone-legend-body">
        <p class="halftone-legend-title">Dot size: {legend.encode === 'projects' ? 'projects' : 'plants'} per cell</p>
        {legend.samples.length > 0 && (
          <ul role="list" class="halftone-legend-scale">
            {legend.samples.map((s, i) => (
              <li key={s.value}>
                <span class="halftone-legend-dot-box" style={{ inlineSize: `${radius * 2}px`, blockSize: `${radius * 2}px` }} aria-hidden="true">
                  <span class="halftone-dot" style={{ ...ink('--map-halftone-neutral'), inlineSize: `${s.radius * 2}px`, blockSize: `${s.radius * 2}px` }} />
                </span>
                {samples[i]}
              </li>
            ))}
          </ul>
        )}
        {legend.categories.length > 0 && (
          <>
            <p class="halftone-legend-title">Color</p>
            <ul role="list" class="halftone-legend-key">
              {legend.categories.map((c) => (
                <li key={c.id}>
                  <span class="halftone-dot halftone-swatch" style={ink(c.ink)} aria-hidden="true" />
                  {c.id === MONO ? 'All matching projects' : label(c.id)}
                </li>
              ))}
            </ul>
          </>
        )}
        <p class="halftone-legend-note">{legendSampleLine(legend)}</p>
        {cap && <p class="halftone-legend-note">{cap}</p>}
      </div>
    </details>
  );
}

function Breakdown({ cell, label }: { cell: HalftoneCell; label: CategoryLabel }) {
  const b = cellBreakdown(cell);
  const head = `${b.projects.toLocaleString('en-US')} ${b.projects === 1 ? 'project' : 'projects'}`;
  return (
    <table class="halftone-cell-table">
      <caption>{head}</caption>
      {b.rows.length > 0 && (
        <tbody>
          {b.rows.map((r) => (
            <tr key={r.id}>
              <th scope="row">
                <span class="halftone-dot halftone-swatch" style={ink(r.ink)} aria-hidden="true" />
                {rowLabel(r.id, b.unit, label)}
              </th>
              <td>{r.value.toLocaleString('en-US')}</td>
            </tr>
          ))}
        </tbody>
      )}
    </table>
  );
}

export function CellTip({ cell, label }: { cell: HalftoneCell; label: CategoryLabel }) {
  return (
    <div class="map-popup halftone-cell-tip">
      <Breakdown cell={cell} label={label} />
    </div>
  );
}

export interface CellProject {
  key: string;
  name: string;
  url: string;
  facts: string;
}

export function CellPopover({ cell, label, projects }: { cell: HalftoneCell; label: CategoryLabel; projects: CellProject[] }) {
  return (
    <div class="map-popup halftone-cell-popover">
      <Breakdown cell={cell} label={label} />
      <ul role="list" class="halftone-cell-projects" aria-label="Projects in this cell">
        {projects.map((p) => (
          <li key={p.key}>
            <a href={p.url} data-detail={p.key}>
              {p.name}
            </a>
            {p.facts && <p>{p.facts}</p>}
          </li>
        ))}
      </ul>
    </div>
  );
}

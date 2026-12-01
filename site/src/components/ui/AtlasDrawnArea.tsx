/**
 * The Drawn area section of the Atlas Filters rail (`docs/site.md#atlas`):
 * *Draw area* starts drawing on the map; *Use current map frame as drawn
 * area* and the west/south/east/north inputs are the keyboard equivalent,
 * each creating a static four-corner area; *Clear drawn area* removes it.
 */
import { useState } from 'preact/hooks';
import { boundsInputRing } from '../../../../lib/draw-area';
import { boundsToRing, ringBounds, type Ring } from '../../../../lib/spatial';

export interface AtlasDrawnAreaProps {
  /** The active drawn area. */
  area?: Ring;
  /** The map's current frame, `[west, south, east, north]`; undefined until the map has drawn. */
  frame?: [number, number, number, number];
  /** Whether the map can draw an area (it has loaded with WebGL). */
  canDraw: boolean;
  onDraw: () => void;
  onArea: (ring: Ring | undefined) => void;
  idPrefix?: string;
}

const EDGES = [
  ['west', 'West'],
  ['south', 'South'],
  ['east', 'East'],
  ['north', 'North'],
] as const;

type Edge = (typeof EDGES)[number][0];

function fmt(x: number): string {
  return String(Math.round(x * 1e4) / 1e4);
}

export function AtlasDrawnArea({ area, frame, canDraw, onDraw, onArea, idPrefix = 'atlas' }: AtlasDrawnAreaProps) {
  const [edges, setEdges] = useState<Record<Edge, string>>({ west: '', south: '', east: '', north: '' });
  const [error, setError] = useState('');
  const id = (s: string) => `${idPrefix}-area-${s}`;

  const apply = (e: Event) => {
    e.preventDefault();
    const r = boundsInputRing(edges);
    if ('error' in r) return setError(r.error);
    setError('');
    onArea(r.ring);
  };
  const useFrame = () => {
    if (!frame) return;
    setError('');
    onArea(boundsToRing(frame));
  };
  const bounds = area ? ringBounds(area) : undefined;

  return (
    <div class="atlas-drawn-area">
      {area && bounds ? (
        <div class="atlas-area-active">
          <p>
            Active: a {area.length}-corner area, from {fmt(bounds[0])}, {fmt(bounds[1])} to {fmt(bounds[2])}, {fmt(bounds[3])}.
          </p>
          <button type="button" class="link-button" onClick={() => onArea(undefined)}>
            Clear drawn area
          </button>
        </div>
      ) : (
        <p class="muted">No drawn area. Projects inside an area you draw stay; the map frame itself never filters.</p>
      )}
      <div class="atlas-area-actions">
        <button type="button" class="atlas-area-button" onClick={onDraw} disabled={!canDraw}>
          Draw area
        </button>
        <button type="button" class="atlas-area-button" onClick={useFrame} disabled={!frame}>
          Use current map frame as drawn area
        </button>
      </div>
      <form class="atlas-area-form" onSubmit={apply} aria-describedby={error ? id('error') : undefined}>
        <fieldset>
          <legend>Or enter its edges (degrees)</legend>
          <div class="atlas-area-edges">
            {EDGES.map(([k, label]) => (
              <label key={k} for={id(k)}>
                <span>{label}</span>
                <input
                  id={id(k)}
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  value={edges[k]}
                  onInput={(e) => setEdges({ ...edges, [k]: (e.currentTarget as HTMLInputElement).value })}
                />
              </label>
            ))}
          </div>
          <button type="submit" class="atlas-area-button">
            Use these edges
          </button>
          {error && (
            <p id={id('error')} class="atlas-area-error" role="alert">
              {error}
            </p>
          )}
        </fieldset>
      </form>
    </div>
  );
}

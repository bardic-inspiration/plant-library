import { describe, expect, it } from 'vitest';
import { boundsInputRing, clickVertex, draftFeatures, finishDraft, rectangleRing, ringFeature, snapsToStart, undoVertex, type DraftVertex } from '../lib/draw-area';
import { AREA_MAX_VERTICES, pointInPolygon } from '../lib/spatial';

/** A corner at screen pixel (x, y), mapped to lon/lat at 0.01° a pixel around Portland. */
const v = (x: number, y: number): DraftVertex => ({ lonLat: [-122.7 + x / 100, 45.5 - y / 100], px: [x, y] });

function place(points: [number, number][]): DraftVertex[] {
  let draft: DraftVertex[] = [];
  for (const [x, y] of points) {
    const r = clickVertex(draft, v(x, y));
    if (r.kind !== 'add') throw new Error(`expected add, got ${r.kind}`);
    draft = r.draft;
  }
  return draft;
}

describe('drawing a polygon', () => {
  it('adds a corner per click', () => {
    expect(place([[0, 0], [100, 0], [100, 100]])).toHaveLength(3);
  });

  it('ignores a click on the last corner, as the two clicks of a double-click', () => {
    const draft = place([[0, 0], [100, 0]]);
    expect(clickVertex(draft, v(102, 1))).toEqual({ kind: 'ignore', reason: 'repeat' });
  });

  it('closes the loop on a click near the first corner once there are three', () => {
    const draft = place([[0, 0], [100, 0], [100, 100]]);
    expect(snapsToStart(draft, [5, 5])).toBe(true);
    const r = clickVertex(draft, v(5, 5));
    expect(r.kind).toBe('close');
    if (r.kind === 'close') expect(r.ring).toHaveLength(3);
  });

  it("doesn't snap with fewer than three corners", () => {
    const draft = place([[0, 0], [100, 0]]);
    expect(snapsToStart(draft, [3, 3])).toBe(false);
    expect(clickVertex(draft, v(30, 3)).kind).toBe('add');
  });

  it('stops adding at the most corners an area may hold', () => {
    const pts: [number, number][] = Array.from({ length: AREA_MAX_VERTICES }, (_, i) => {
      const a = (i / AREA_MAX_VERTICES) * 2 * Math.PI;
      return [500 + 300 * Math.cos(a), 500 + 300 * Math.sin(a)];
    });
    const draft = place(pts);
    expect(clickVertex(draft, v(500, 500))).toEqual({ kind: 'ignore', reason: 'full' });
    expect(finishDraft(draft)).toHaveLength(AREA_MAX_VERTICES);
  });

  it('undoes the last corner', () => {
    expect(undoVertex(place([[0, 0], [100, 0], [100, 100]]))).toHaveLength(2);
    expect(undoVertex([])).toEqual([]);
  });

  it('finishes only with an area: three corners not on one line', () => {
    expect(finishDraft(place([[0, 0], [100, 0]]))).toBeUndefined();
    expect(finishDraft(place([[0, 0], [100, 0], [200, 0]]))).toBeUndefined();
    expect(finishDraft(place([[0, 0], [100, 0], [100, 100]]))).toEqual([
      [-122.7, 45.5],
      [-121.7, 45.5],
      [-121.7, 44.5],
    ]);
  });

  it('a concave drawn polygon excludes a point in its bounding box but outside it', () => {
    const ring = finishDraft(place([[0, 0], [200, 0], [200, 200], [100, 50], [0, 200]]))!;
    expect(pointInPolygon(...v(100, 20).lonLat, ring)).toBe(true);
    expect(pointInPolygon(...v(100, 150).lonLat, ring)).toBe(false);
  });
});

describe('drawing a rectangle', () => {
  it('is four corners from the south-west, whichever way it is dragged', () => {
    expect(rectangleRing(v(100, 100), v(0, 0))).toEqual([
      [-122.7, 44.5],
      [-121.7, 44.5],
      [-121.7, 45.5],
      [-122.7, 45.5],
    ]);
  });

  it('ignores a drag too small to mean one', () => {
    expect(rectangleRing(v(0, 0), v(2, 50))).toBeUndefined();
  });
});

describe('the draft on the map', () => {
  it('draws the corners, the first marked, and a path to the pointer', () => {
    const draft = place([[0, 0], [100, 0], [100, 100]]);
    const fc = draftFeatures(draft, { lonLat: [-122, 45], snap: false });
    expect(fc.features[0].geometry).toEqual({ type: 'LineString', coordinates: [...draft.map((d) => d.lonLat), [-122, 45]] });
    expect(fc.features.slice(1).map((f) => f.properties)).toEqual([
      { first: true, snap: false },
      { first: false, snap: false },
      { first: false, snap: false },
    ]);
  });

  it('closes the path to the first corner and marks it when the pointer snaps', () => {
    const draft = place([[0, 0], [100, 0], [100, 100]]);
    const fc = draftFeatures(draft, { lonLat: [-122, 45], snap: true });
    const line = fc.features[0].geometry as { coordinates: number[][] };
    expect(line.coordinates.at(-1)).toEqual(draft[0].lonLat);
    expect(fc.features[1].properties).toEqual({ first: true, snap: true });
  });

  it('draws no path for a single corner without a pointer', () => {
    expect(draftFeatures(place([[0, 0]])).features.map((f) => f.geometry.type)).toEqual(['Point']);
  });

  it('draws the active area as a closed polygon, or nothing', () => {
    const ring = finishDraft(place([[0, 0], [100, 0], [100, 100]]))!;
    expect(ringFeature(ring).features[0].geometry.coordinates[0]).toEqual([...ring, ring[0]]);
    expect(ringFeature(undefined).features).toEqual([]);
  });
});

describe('typed edges', () => {
  it('make a four-corner area', () => {
    expect(boundsInputRing({ west: '-122.6', south: '47.3', east: '-122', north: '47.9' })).toEqual({
      ring: [
        [-122.6, 47.3],
        [-122, 47.3],
        [-122, 47.9],
        [-122.6, 47.9],
      ],
    });
  });

  it.each([
    [{ west: '', south: '47.3', east: '-122', north: '47.9' }, /all four/],
    [{ west: 'x', south: '47.3', east: '-122', north: '47.9' }, /all four/],
    [{ west: '-190', south: '47.3', east: '-122', north: '47.9' }, /−180 to 180/],
    [{ west: '-122', south: '47.3', east: '-122.6', north: '47.9' }, /West must be less/],
    [{ west: '-122.6', south: '47.9', east: '-122', north: '47.3' }, /South must be less/],
    [{ west: '-122.6', south: '47.30001', east: '-122', north: '47.30002' }, /too small/],
  ])('are refused when malformed: %o', (input, message) => {
    const r = boundsInputRing(input);
    expect('error' in r && r.error).toMatch(message);
  });
});

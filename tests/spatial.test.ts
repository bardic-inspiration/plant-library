import { describe, expect, it } from 'vitest';
import { buildData } from '../lib/build-data';
import { atlasFacetCounts, parseAtlasQuery, queryAtlas, serializeAtlasQuery } from '../lib/atlas-query';
import {
  AREA_MAX_VERTICES,
  bboxToArea,
  boundsToRing,
  normalizeRing,
  parseArea,
  pointInPolygon,
  projectInArea,
  serializeArea,
  type Ring,
} from '../lib/spatial';
import { FIXTURES } from './helpers';

/** A2 pilot: drawn-area geometry, `area` URL encoding, and legacy `bbox` (docs/site.md#atlas, #101). */

const square: Ring = [
  [0, 0],
  [10, 0],
  [10, 10],
  [0, 10],
];

describe('pointInPolygon', () => {
  it('includes interior points of a convex ring and excludes exterior ones', () => {
    expect(pointInPolygon(5, 5, square)).toBe(true);
    expect(pointInPolygon(0.0001, 9.9999, square)).toBe(true);
    expect(pointInPolygon(-1, 5, square)).toBe(false);
    expect(pointInPolygon(5, 11, square)).toBe(false);
  });

  it('counts points on an edge or a vertex as inside', () => {
    expect(pointInPolygon(0, 5, square)).toBe(true);
    expect(pointInPolygon(5, 0, square)).toBe(true);
    expect(pointInPolygon(10, 10, square)).toBe(true);
    expect(pointInPolygon(10, 3, square)).toBe(true);
    const tri: Ring = [
      [0, 0],
      [4, 0],
      [0, 4],
    ];
    // On the diagonal hypotenuse.
    expect(pointInPolygon(2, 2, tri)).toBe(true);
    expect(pointInPolygon(2.0001, 2.0001, tri)).toBe(false);
  });

  it('handles a concave ring: the notch is outside though inside the bounding box', () => {
    // A "U": the notch spans x 3..7 from y 3 up to the top.
    const u: Ring = [
      [0, 0],
      [10, 0],
      [10, 10],
      [7, 10],
      [7, 3],
      [3, 3],
      [3, 10],
      [0, 10],
    ];
    expect(pointInPolygon(5, 6, u)).toBe(false);
    expect(pointInPolygon(5, 1, u)).toBe(true);
    expect(pointInPolygon(1, 9, u)).toBe(true);
    expect(pointInPolygon(8.5, 9, u)).toBe(true);
    // The notch's floor and walls are boundary.
    expect(pointInPolygon(5, 3, u)).toBe(true);
    expect(pointInPolygon(7, 6, u)).toBe(true);
  });

  it('rejects points outside the bounding box', () => {
    expect(pointInPolygon(200, 5, square)).toBe(false);
    expect(pointInPolygon(5, -0.0001, square)).toBe(false);
  });

  it('applies the even-odd rule to self-intersecting rings', () => {
    // Bow tie: two triangles meeting at (5, 5).
    const bowTie: Ring = [
      [0, 0],
      [10, 10],
      [10, 0],
      [0, 10],
    ];
    expect(pointInPolygon(2, 5, bowTie)).toBe(true);
    expect(pointInPolygon(8, 5, bowTie)).toBe(true);
    expect(pointInPolygon(5, 2, bowTie)).toBe(false);
    expect(pointInPolygon(5, 5, bowTie)).toBe(true); // the crossing lies on both edges
    // Pentagram: the doubly-wound centre pentagon is outside under even-odd.
    const star: Ring = [0, 2, 4, 1, 3].map((k) => {
      const a = Math.PI / 2 + (k * 2 * Math.PI) / 5;
      return [10 * Math.cos(a), 10 * Math.sin(a)] as [number, number];
    });
    expect(pointInPolygon(0, 0, star)).toBe(false);
    expect(pointInPolygon(0, 8, star)).toBe(true); // in the top point
  });

  it('never matches a degenerate ring or a non-finite point', () => {
    expect(pointInPolygon(0, 0, square.slice(0, 2))).toBe(false);
    expect(pointInPolygon(Number.NaN, 5, square)).toBe(false);
  });
});

describe('area URL encoding', () => {
  it('round-trips a ring rounded to 4 decimals', () => {
    const value = serializeArea([
      [-122.123456, 47.000049],
      [-122.0, 47.4],
      [-121.99995, 47.8],
    ]);
    expect(value).toBe('-122.1235,47;-122,47.4;-121.9999,47.8');
    expect(parseArea(value)).toEqual([
      [-122.1235, 47],
      [-122, 47.4],
      [-121.9999, 47.8],
    ]);
    expect(serializeArea(parseArea(value)!)).toBe(value);
  });

  it('omits the repeated closing vertex and consecutive repeats', () => {
    expect(parseArea('0,0;1,0;1,0;1,1;0,0')).toEqual([
      [0, 0],
      [1, 0],
      [1, 1],
    ]);
    expect(serializeArea([...square, [0, 0]])).toBe('0,0;10,0;10,10;0,10');
  });

  it('silently drops malformed rings', () => {
    for (const bad of [
      '',
      '0,0;1,1', // fewer than 3 vertices
      '0,0;1,0;0,0', // fewer than 3 once closed
      '0,0;1,0;x,1',
      '0,0;1,0;1',
      '0,0;1,0;1,1,1',
      '0,0;1,0;,1',
      '0,0;1,0;Infinity,1',
      '0,0;181,0;1,1', // longitude out of range
      '0,0;1,91;1,1', // latitude out of range
      '0,0;1,1;2,2', // no area
    ]) {
      expect(parseArea(bad), bad).toBeUndefined();
      expect(parseAtlasQuery(`?area=${encodeURIComponent(bad)}`).extra.area, bad).toBeUndefined();
    }
    expect(parseArea(undefined)).toBeUndefined();
    expect(serializeArea([[0, 0]])).toBe('');
  });

  it(`accepts up to ${AREA_MAX_VERTICES} vertices and no more`, () => {
    const circle = (n: number) =>
      Array.from({ length: n }, (_, i) => [Math.cos((i * 2 * Math.PI) / n), Math.sin((i * 2 * Math.PI) / n)]);
    expect(normalizeRing(circle(AREA_MAX_VERTICES))).toHaveLength(AREA_MAX_VERTICES);
    expect(normalizeRing(circle(AREA_MAX_VERTICES + 1))).toBeUndefined();
  });

  it('keeps area canonical in the Atlas URL', () => {
    const q = parseAtlasQuery('?area=-122.50001,47.4;-122.1,47.4;-122.1,47.8;-122.50001,47.4');
    expect(q.extra.area).toBe('-122.5,47.4;-122.1,47.4;-122.1,47.8');
    expect(parseAtlasQuery(serializeAtlasQuery(q))).toEqual(q);
  });
});

describe('legacy bbox', () => {
  it('converts w,s,e,n into the equivalent four-corner area', () => {
    expect(boundsToRing([-122.6, 47.3, -122, 47.9])).toEqual([
      [-122.6, 47.3],
      [-122, 47.3],
      [-122, 47.9],
      [-122.6, 47.9],
    ]);
    expect(bboxToArea('-122.6,47.3,-122.0,47.9')).toBe('-122.6,47.3;-122,47.3;-122,47.9;-122.6,47.9');
    for (const bad of ['', '1,2,3', '-122,47.9,-122.6,47.3', '-200,0,0,10', 'a,b,c,d']) expect(bboxToArea(bad), bad).toBe('');
  });

  it('parses into area on the Atlas query and is never kept itself', () => {
    const q = parseAtlasQuery('?bbox=-122.6,47.3,-122.0,47.9&type=project');
    expect(q.extra).toEqual({ area: '-122.6,47.3;-122,47.3;-122,47.9;-122.6,47.9' });
    expect(serializeAtlasQuery(q)).toBe(`?area=${encodeURIComponent(q.extra.area)}`);
    // An explicit area wins; a malformed bbox is dropped.
    expect(parseAtlasQuery('?bbox=-122.6,47.3,-122.0,47.9&area=0,0;1,0;1,1').extra).toEqual({ area: '0,0;1,0;1,1' });
    expect(parseAtlasQuery('?bbox=nope').extra).toEqual({});
  });
});

describe('drawn area in queryAtlas', () => {
  const index = buildData({ dataRoot: FIXTURES }).index;
  const run = (search: string) => queryAtlas(index, parseAtlasQuery(search));
  const projectKeys = (search: string) => run(search).projects.map((p) => p.record.key);
  const area = (ring: Ring) => `area=${encodeURIComponent(serializeArea(ring))}`;

  it('filters a legacy bbox URL identically to its area', () => {
    const fromBbox = projectKeys('?bbox=-122.6,47.3,-122.0,47.9');
    expect(fromBbox).toEqual(['project/bellevue-grove-park', 'project/bothell-main-street', 'project/pine-street-trees']);
    expect(projectKeys(`?${area(boundsToRing([-122.6, 47.3, -122, 47.9]))}`)).toEqual(fromBbox);
  });

  it('excludes projects inside a diagonal polygon’s bounding box but outside the polygon', () => {
    // A strip from Seattle north-east to Bothell; Bellevue sits inside its bounding box, south-east of the strip.
    const strip: Ring = [
      [-122.4, 47.48],
      [-122.15, 47.8],
      [-122.15, 47.88],
      [-122.4, 47.56],
    ];
    expect(projectKeys(`?${area(strip)}`)).toEqual(['project/bothell-main-street', 'project/pine-street-trees']);
  });

  it('includes a project on the boundary', () => {
    const edge = boundsToRing([-122.2, 47.5, -122.0, 47.7]); // Bellevue lies on the west edge
    expect(projectKeys(`?${area(edge)}`)).toEqual(['project/bellevue-grove-park']);
  });

  it('ANDs with geo.state and scopes species and facet counts', () => {
    const border = area(boundsToRing([-118.5, 45.9, -118.3, 46.1]));
    expect(projectKeys(`?${border}`)).toEqual(['project/stateline-orchard-campus', 'project/umatilla-bank-restoration']);
    const or = run(`?${border}&geo.state=OR`);
    expect(or.projects.map((p) => p.record.key)).toEqual(['project/umatilla-bank-restoration']);
    expect(or.species.map((s) => s.record.key).sort()).toEqual(['plant/achillea-millefolium', 'plant/camassia-quamash']);

    const counts = atlasFacetCounts(index, parseAtlasQuery(`?${border}&geo.state=OR`));
    expect(counts['geo.state']).toMatchObject({ WA: 1, OR: 1, CA: 0 });
    expect(counts['geo.ecoregion']['10']).toBe(1);
  });

  it('matches nothing outside every project, and fails closed for a project with no location', () => {
    expect(run(`?${area(boundsToRing([0, 0, 1, 1]))}`).projects).toEqual([]);
    expect(run(`?${area(boundsToRing([0, 0, 1, 1]))}`).species).toEqual([]);
    expect(projectInArea({}, square)).toBe(false);
    expect(projectInArea({ location: [5, 5] }, square)).toBe(true);
  });
});

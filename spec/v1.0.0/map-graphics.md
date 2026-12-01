---
depends: []
---

# Map graphics and halftone dot density

## Goal

Keep hundreds of projects and dense multi-species planting distributions crisp,
legible, and unmistakable across every zoom level. Offer two complementary
graphic modes on the same MapLibre canvas—**Pins** for discrete project
inspection and a signature **Halftone** color-coded dot density map for
reading geographic intensity and planting composition at a glance—built
entirely from the site's CSS tokens and static GeoJSON layers (P4, P9, P10).

## Design

The **Pins** | **Halftone** switch, the halftone's tokens, layer, size
encoding, color coding, rosettes, native-range pairing, re-binning, legend,
cell hover table, drill-down and cell popover, the Pins popover's facts,
and the retirement of the v1 `plant-use` choropleth are built
([docs/map.md](../../docs/map.md#halftone-mode), D76, D77, D78). The Pins
popover's palette match % and the removal of palette points are A5's
([palettes.md](palettes.md#role-in-the-atlas)); *Open details* and the
cell popover's links opening the Project modal are A4's
([details.md](details.md)). What remains: Pins clustering at scale.

### Pins clustering at scale

Projects cluster up to zoom 11 at a 48 px radius (D44), with MapLibre's
GeoJSON clustering.

## Cases

- 500 generated fixture projects across WA/OR/CA: Pins mode clusters with
  zero overlaps at zooms 4–7.

## Done when

- `tests/map.test.ts` verifies 500 generated projects cluster cleanly in
  Pins mode.

## Open questions

- MapLibre draws a cluster at its members' centroid, so at a 48 px radius
  some 500-project inputs overlap discs (12 of 40 generated sets), and no
  radius removes that: raise the radius, cluster in the page drawing each
  cluster at its seed point, or relax the goal? (comment on #106)

## Out of scope

- Continuous Gaussian heatmaps or blurred density surfaces.
- Custom WebGL fragment shaders or deck.gl integration.
- Overlapping multi-query comparison sets in separate colors (earmarked for
  v1.1).
- Animated dot transitions across completion years (time-series playback).

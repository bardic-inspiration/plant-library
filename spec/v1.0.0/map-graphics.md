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
encoding, color coding, rosettes, native-range pairing, and re-binning,
and the retirement of the v1 `plant-use` choropleth are built
([docs/map.md](../../docs/map.md#halftone-mode), D76, D77). What remains:
Pins mode's popover and palette changes, and the halftone legend and cell
interaction.

### Pins mode

Carries forward the v1 project layer ([docs/map.md](../../docs/map.md#projects))
tuned for the Atlas:

- **Marks:** projects in the active query draw as crisp circular pins colored
  by `projectType` (`content.css` accent tokens); `constructed` is filled,
  `proposed` is a ring (`--map-mark-empty` interior with accented stroke).
- **Clustering:** points cluster up to zoom 11 at a 48 px radius (black disc
  with white count, larger from 10 projects, D44). Clicking a cluster zooms to
  its expansion zoom.
- **Quantity scaling:** when plant filters or explicit species are active,
  individual pins scale their radius from `--map-mark-radius` to
  `--map-mark-radius-max` by the square root of each project's matching plant
  quantity over the largest drawn (D47).
- **Palette points removed:** palettes are no longer plotted as points on the
  map ([palettes.md](palettes.md#role-in-the-atlas)).
- **Popovers & hover sync:** hovering a Project row in the right panel
  highlights its pin with a crisp focus ring; clicking a pin opens a compact
  popover (project name, location, type, size, matched quantity or palette
  match % when active, and an *Open details* button that launches the Project
  modal).

### Halftone dot density mode

A **color-coded halftone dot density map** styled like Swiss architectural
cartography and multi-ink Risograph printing: crisp, hard-edged circular ink
dots arranged on a regular **hexagonal (60° staggered) screen** over the pure
white basemap and thin black coastlines—zero blurry heatmaps, zero fuzzy
gradients, zero muddy alpha overlap.

#### Halftone legend and cell interaction

- **Legend:** crisp white box with 1px black rule in the bottom corner of the
  map showing:
  1. **Graduated dot scale:** 3 sample halftone dots (min, mid, max) labelled
     with exact integer counts (`1`, `4`, `12 projects` or `25`, `250`,
     `1,400 plants`).
  2. **Color key:** only the categories present in the active halftone field,
     each with a colored dot swatch and text label (never color alone, WCAG
     2.2 AA).
  3. **Sample-size line:** *"Based on N matching projects entered"* (honoring
     D65/D67).
- **Hover tooltip:** hovering any halftone cell displays a crisp tabular
  summary of that cell—number of projects and breakdown by active color
  category (e.g. *"6 projects · 420 Tree · 310 Shrub · 180 Graminoid"*).
- **Click drill-down:** clicking a halftone cell either zooms in one tier (if
  the cell holds projects spread across multiple locations at low zoom) or
  opens a compact popover listing the projects inside that cell (each linking
  directly to its Project detail modal), so the user is never trapped in an
  aggregate view.

## Cases

- Clicking a halftone cell with 3 projects opens the cell popover listing all
  3 projects; clicking one opens its Project detail modal.
- 500 generated fixture projects across WA/OR/CA: Pins mode clusters with zero
  overlaps at zooms 4–7; Halftone mode bins in < 50 ms with zero overlapping
  rosette sub-dots (the binning half is built, D76).

## Done when

- `tests/map.test.ts` verifies 500 generated projects cluster cleanly in
  Pins mode (token provenance and halftone ink contrast are built, D77).
- Playwright visual snapshot & `npm run a11y` check both Pins mode and
  Halftone mode (including legend and cell popover) at `1280×800` and
  `360×740`.

## Open questions

None. (Pitch and rosette spacing were set in the A3 pilot, D76; they can be
retuned visually with `npm run snapshots` when the layer is drawn.)

## Out of scope

- Continuous Gaussian heatmaps or blurred density surfaces.
- Custom WebGL fragment shaders or deck.gl integration.
- Overlapping multi-query comparison sets in separate colors (earmarked for
  v1.1).
- Animated dot transitions across completion years (time-series playback).

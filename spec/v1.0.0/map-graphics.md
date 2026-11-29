---
depends: [atlas, spatial-filters]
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

### Display mode switch

Because both Projects and Species panels are visible simultaneously
([atlas.md](atlas.md#desktop-layout)), the map's graphic representation is an
explicit control on the map toolbar rather than tied to a panel switch:

- **`Pins`** (`map=pins`, default on opening): discrete project points,
  clustered when zoomed out.
- **`Halftone`** (`map=halftone`): color-coded halftone dot density grid over
  the active query results.

Switching modes preserves camera position, active filters, and active boundary
overlays, and writes `map=halftone` to the URL when non-default.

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

#### Visual aesthetic and tokens

- **Ground & linework:** pure white land (`--map-land`), light gray water
  (`--map-water`), crisp 1px black coastlines (`--map-coast`), muted roads and
  boundaries underneath so the vibrant halftone ink dots carry the visual
  figure.
- **Hard-edged dots at full ink:** dots draw as crisp solid circles (100%
  fill, zero blur) using the site's 8 verified high-contrast accent hues from
  `tokens/content.css` (`--p-green`, `--p-teal`, `--p-blue`, `--p-purple`,
  `--p-magenta`, `--p-vermillion`, `--p-ochre`, `--p-olive`), each guaranteed
  `>= 3:1` against `--map-land` (white) by `tests/styles.test.ts`.
- **Layer order:** halftone dots sit **above** boundary overlays, coastlines,
  and roads, and **below** place labels (which carry `--map-halo` white halos
  so text holds `>= 4.5:1` over any dot) and **below** the drawn-area outline.
- **Halftone tokens (`site/src/styles/tokens/map.css`):**
  - `--map-halftone-radius-min` (e.g. `2.5px`): smallest visible data dot so
    even a 1-project / low-quantity cell stays crisp and legible.
  - `--map-halftone-radius-max` (e.g. `9px`): largest single-category dot
    (leaves deliberate white negative space between adjacent hex cells so the
    screen reads as crisp halftone rather than solid merged blobs).
  - `--map-halftone-rosette-max` (e.g. `5.5px`): largest sub-dot radius
    within a multi-ink rosette cell.
  - `--map-halftone-stroke` (`var(--p-white)`): thin `0.75px` white knockout
    stroke around rosette sub-dots so neighboring ink dots stay razor-sharp.
  - `--map-halftone-neutral` (`var(--p-black)`): fallback monochrome halftone
    ink when color coding is set to *Single ink* or a single uncategorized
    metric.

#### Hexagonal screen and zoom adaptation

`lib/halftone.ts` (pure TypeScript, client-safe, zero external dependencies)
bins the active query's projects into a pointy-top **axial hexagonal grid** in
Web Mercator meters:

- **Zoom-tiered pitch:** cell pitch snaps cleanly across discrete zoom tiers
  (each step halving the geographic cell spacing as the user zooms in by ~1
  zoom level, e.g. ~45 km at zoom 5 statewide → ~22 km at zoom 6 → ~11 km at
  zoom 7 → ~5.5 km at zoom 8 → ~2.7 km at zoom 9 → ~1.4 km at zoom 10+) so
  the on-screen dot spacing stays consistently around **16–24 px**—preserving
  the unmistakable halftone screen cadence from a three-state overview down to
  a single metro corridor.
- **Deterministic placement:** hex cell centers are derived strictly from
  projected coordinates (never screen pixel offsets), so dots never shimmer or
  jump during panning; they re-bin cleanly only when crossing a zoom tier
  threshold.

#### Size encoding: Projects vs. Quantity

A compact control beside the Halftone toggle selects what dot area encodes
(`encode` URL parameter):

| Encoding | URL value | Metric per hex cell (and category) | Scaling |
|---|---|---|---|
| **Projects** | `projects` (default when no plant filter is active) | Count of distinct matching projects in the cell | Square-root area scale: `r = r_min + (r_max − r_min) × √(v / v_max)` |
| **Quantity** | `quantity` (default when plant filters or specific species are active) | Sum of matching plant quantities across projects in the cell | Square-root area scale over `v_max` across active cells (capped gently at the 98th percentile if an extreme outlier exists, noted in the legend) |

Area—never radius—scales linearly with the value so a cell with 4× the
quantity has 4× the dot area, not 16×.

#### Color coding and multi-ink rosettes

A second compact selector chooses what ink hue encodes (`color` URL
parameter):

| Color mode | URL value | Hue mapping | Default when |
|---|---|---|---|
| **Plant form** | `form` | Each plant's `form` mapped to its `content.css` `--accent` hue (Tree = green, Shrub = teal, Subshrub = olive, Forb = magenta, Graminoid = ochre, Fern = blue, Vine = purple, Bulb = vermillion) | Plant filters are active or exploring multi-species planting |
| **Project type** | `projectType` | Each project's `projectType` mapped to its `content.css` `--accent` hue | Opening state / project-focused queries |
| **Selected species** | `species` | Assigns up to 6 distinct accent hues deterministically (in sorted species key order) to each explicitly selected species; any remaining species fold into `--map-halftone-neutral` | 2–6 explicit `species` chips are active |
| **Single ink** | `mono` | All dots draw in `--map-halftone-neutral` (pure black architectural halftone) | User preference for stark monochrome density |

**Multi-ink rosettes (mixed cells):**
When a hex cell holds projects or plants spanning multiple color categories
(for example, Seattle projects planting trees, shrubs, and grasses in the same
cell):

- **Single category in cell:** draws one centered dot at the hex center, sized
  from `--map-halftone-radius-min` to `--map-halftone-radius-max`.
- **2–6 categories in cell:** arranges one dot per category present (ordered
  deterministically by category rank, largest near center or clockwise by
  vocabulary order so layout never jitters) in a tight **halftone rosette**
  inside the cell (pair, equilateral triangle, diamond, pentagon, or
  center+ring). Each sub-dot is sized by its category's share/value up to
  `--map-halftone-rosette-max` with a crisp white knockout stroke
  (`--map-halftone-stroke`).
- **Why rosettes instead of stacked circles or alpha blending:** every ink hue
  stays at full contrast (`>= 3:1`), minority categories remain visible
  alongside dominant ones (so a metro area's grasses aren't buried behind its
  trees), and overlapping ranges look like a genuine multi-ink print!
- **Rendering:** emitted as a plain GeoJSON `FeatureCollection` of points with
  `radius` and `color` properties to a single native MapLibre `circle` layer—no
  custom WebGL shaders, no sprite sheet, no new dependencies.

#### Native range pairing

When exactly **one** species is in the active Species results (e.g. Flagship
Task 1: *Projects containing Acer circinatum*), the map retains the optional
**Native range** layer underneath the water layer (D48: pale green fill
`--map-native-range` over its native states, or a note if none recorded). In
Halftone mode, vibrant halftone dots of *where the species was planted* sit
directly over its subtle native-range tint, making out-of-range planting
immediately legible.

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

### Retiring the v1 `plant-use` choropleth

The v1 `plant-use` choropleth overlay ([docs/map.md](../../docs/map.md#the-use-choropleth))
is retired from `config/overlays.json` in v1.0.0:

- Halftone dot density answers the same geographic distribution question
  without polygon-area distortion (where large rural counties or states
  visually overwhelm dense urban planting).
- `config/overlays.json` stays focused on reference boundary layers (`states`,
  `ecoregions`, and future `counties`, `zones`, `watersheds`), keeping the
  Overlays menu clean and P4-extensible.

### Scale and performance

- `binHalftone(projects, options)` runs synchronously in memory; for 500
  projects across WA/OR/CA, hex binning and GeoJSON generation must complete
  in **< 50 ms** on a standard laptop CPU (tested in Vitest).
- Re-binning runs on filter changes, encoding/color toggles, and zoom-tier
  crossings only—never on every animation frame during pan or smooth zoom.

## Cases

- Opening state (`map=pins`): all fixture projects plot clustered at zooms
  4–7 with zero overlapping marks; switching to `map=halftone` immediately
  renders the portfolio as a crisp hexagonal halftone field colored by project
  type.
- Filtering to `plant.form=graminoid` and `geo.state=WA`, then switching to
  `map=halftone` with `encode=quantity`: dots appear only in WA, colored in
  the Graminoid ochre ink (`--p-ochre`), sized by square root of grass
  quantity per hex cell, with a legend showing exact min/mid/max quantities.
- Filtering to 3 species (`species=plant/a&species=plant/b&species=plant/c`)
  with `map=halftone&color=species`: cells containing all 3 species draw
  3-dot triangular rosettes in 3 distinct accent hues; cells with only 1
  species draw a single centered dot in that species' hue.
- Single species selected (*Garrya elliptica*, native to OR and CA, planted
  in WA): halftone dots appear in WA outside the pale green native-range
  states.
- Clicking a halftone cell with 3 projects opens the cell popover listing all
  3 projects; clicking one opens its Project detail modal.
- 500 generated fixture projects across WA/OR/CA: Pins mode clusters with zero
  overlaps at zooms 4–7; Halftone mode bins in < 50 ms with zero overlapping
  rosette sub-dots.

## Done when

- `lib/halftone.ts` has unit tests covering hex coordinate binning, zoom-tier
  pitch selection, project-count vs. quantity aggregation, square-root radius
  scaling, single-dot vs. 2–6-category rosette layout (verifying no sub-dot
  overlap within a cell), deterministic color assignment, and a 500-project
  performance benchmark (< 50 ms).
- `tests/map.test.ts` verifies every color in the Pins and Halftone styles
  comes from CSS tokens (sentinel token test, D44), every halftone ink holds
  `>= 3:1` contrast against `--map-land`, and 500 generated projects cluster
  cleanly in Pins mode.
- Playwright visual snapshot & `npm run a11y` check both Pins mode and
  Halftone mode (including legend and cell popover) at `1280×800` and
  `360×740`.
- `plant-use` choropleth is removed from `config/overlays.json` and the
  retired overlay tests are updated.

## Open questions

None. (Exact screen-space pitch tuning and rosette spacing will be refined
visually during the A3 pilot with `npm run snapshots`.)

## Out of scope

- Continuous Gaussian heatmaps or blurred density surfaces.
- Custom WebGL fragment shaders or deck.gl integration.
- Overlapping multi-query comparison sets in separate colors (earmarked for
  v1.1).
- Animated dot transitions across completion years (time-series playback).

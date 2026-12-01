# Map

## Purpose

The map component that the map view and detail pages draw with: fast,
restyled entirely from the site's tokens, open source, served as static
files with no tile service, and taking new overlays as configuration (P4,
P9, P10).

## Behavior

### Engine

**MapLibre GL JS** (BSD-3-Clause) renders the map, reading the basemap from
a **PMTiles** archive (BSD) by HTTP range requests, so any static server
that honors ranges can serve it (`npm run preview` does). There is no API
key, usage term, or vendor.

MapLibre is loaded only on pages with a map, and only when the map scrolls
into view: `site/src/islands/MapView.tsx` imports it, its worker, the
PMTiles protocol, and MapLibre's stylesheet when an `IntersectionObserver`
first sees the map. Pages without a map never fetch any of it. Without
WebGL the component says so instead of drawing.

### Basemap

OpenStreetMap data in the Protomaps basemap schema (data under ODbL,
credited on the map), cut by `npm run basemap` (`scripts/basemap.ts`):

- the source is the newest Protomaps daily build, or `BASEMAP_SOURCE`;
- the extract is `go-pmtiles extract`, run at a pinned version with
  `go run`, so nothing is installed;
- the box is the three states' bounding box from `geo/states.topojson`,
  with half a degree of margin, and the zooms run from 0 to `basemap.maxZoom`
  in `config/site.json` (10 here; each level roughly doubles the file);
- the file goes to `site/public/` at `basemap.file`, and is published with
  the site, never committed (it is in `.gitignore`).

The deploy workflow cuts it before the build, once a week, and caches it
([workflow.md](workflow.md#ci)). If the cut fails, the site still deploys
and the map draws its marks on plain land, with a warning on the run (D42).
Pull request builds have no basemap.

### The style is built from the tokens

`npm run build:map` (`scripts/build-map.ts`, part of `npm run build`) writes
`site/public/map/style.json` from the token files with `buildMapStyle` in
`lib/map-style.ts`. Its colors, line widths, mark sizes, and label sizes are
the `--map-*` tokens in `site/src/styles/tokens/map.css`; project marks take
each project type's accent from `content.css`. Changing a token restyles the
map on the next build.

| Layer | Draws |
|---|---|
| `background`, `earth` | Land, white |
| `water`, `coast` | Water, a light gray, outlined in a thin black line |
| `roads-highway`, `roads-major` | Highways from zoom 5 and major roads from zoom 8, thin gray lines |
| `boundaries` | State and national lines, thin black |
| `halftone-dots` | The Atlas's Halftone mode: `binHalftone`'s dots, each in its ink's color at its radius, rosette sub-dots with a white knockout stroke; hidden in Pins mode ([below](#halftone-mode)) |
| `places-region`, `places-locality` | State names (uppercase, letter-spaced, to zoom 7) and towns by their `min_zoom` |
| `project-clusters`, `project-cluster-count` | Clusters: black discs with a white count, larger from ten projects |
| `native-range-fill`, `native-range-line` | A single plant's native states in the map view, a pale fill with a strong outline (`--map-native-range*`), under the water |
| `project-points` | Projects, colored by type; constructed is filled, proposed is a ring; a mark with a `size` (0–1) grows from `--map-mark-radius` to `--map-mark-radius-max` |
| `palette-points`, `palette-centers` | Palettes with a site location: a dark disc (`--map-palette`) with a light center (`--map-palette-center`), unclustered, over the projects (D55); left out of the Atlas's map, where palettes are comparison references, not points (D83) |
| `project-selection` | The Atlas's reference project (`palette=project/<id>`): a `--map-selection` ring at `--map-highlight-radius`, over the projects, under the hover ring |
| `bbox-fill`, `bbox-line` | The drawn area (or the map view's box): a `--map-selection` tint at `--map-selection-opacity` and a dashed `--map-line-mark` outline, over the basemap and overlays, under the projects |
| `area-draft-line`, `area-draft-corners` | An area being drawn: the dashed path through its corners to the pointer, and the corners, the first ringed more heavily and grown when the pointer snaps to it; over every mark |

Overlays go under the water layer (`OVERLAY_BEFORE`), so state and county
polygons that run out over water to the state line are hidden by the
coastline, and no shoreline-clipped copies of the layers are needed (D41).
Without a basemap they go under the drawn area, which stays over them.

The opening view is the three states' bounds, written into the style's
metadata.

### Glyphs

Labels are set in Montserrat, from the same `@fontsource/montserrat` files
the site uses. `build:map` writes MapLibre glyph ranges (signed distance
fields, 24 px with a 3 px buffer, in protobuf) for the body and strong
weights into `site/public/map/glyphs/<font stack>/<range>.pbf`, for every
256-codepoint range the Latin and Latin Extended subsets cover
(`lib/glyphs.ts`, `lib/glyph-fonts.ts`). The style draws no icons, so there
is no sprite (D43).

### Projects

A project is a point, its `location` (D40). The index carries it on the
project's card, with `quantities` (each plant it refs, by key, with the
quantity listed), and `projectFeatures` in `lib/map-data.ts` turns the index
into the map's GeoJSON: every project, or, in the map view, the projects
`mapResults` draws for the results, with `quantity` and `size` (the square
root of quantity over the largest drawn, D47). Points cluster up to zoom 11
with a 64 px radius (`CLUSTER` in `lib/map-style.ts`, D79). Clicking a cluster
zooms to where it splits; clicking a project opens a popup with its card,
and the matching plants' quantity when it has one; the Atlas's concise
popover gives the type and place, size, and matched quantity
(`projectFacts`).

`MapView` takes the page's index, the features to draw (redrawn when they
change), native states, an opening position, and an `onMove` callback with
the center, zoom, and bounds each time the map settles. It sets
`data-projects-rendered` to the number of project and palette marks drawn
once the map is idle, which the built-site check reads.

### Palettes

A palette whose `site` has a `location` is a point of its own kind, from its
own unclustered source (`PALETTE_SOURCE`): the index carries the point on
the palette's card, and `paletteFeatures` in `lib/map-data.ts` draws every
located palette, or, in the map view, those in the results (`mapResults`
gives them as `palettes`). Clicking one opens its card. A map given only
project `features` (a detail page's) draws no palettes unless it is also
given `palettes`.

The style guide shows the map with the library's projects and a legend.

### Small maps on detail pages

A project page (its location), a palette page (its site's location), and a
plant page's Used on (its projects) draw the same component, `compact`: `--map-height-compact` tall, with no
layer list or filter tools, and with MapLibre's cooperative gestures, so a
page scroll or a one-finger drag passes over the map and zooming takes a
modifier key or two fingers. The page passes the features at build,
`detailFeatures` in `lib/map-data.ts` (a project's own point, or the
projects that list a plant, sized by the quantity of it each lists, as the
map view draws that plant alone), and `fit`, the box around them
(`featureBounds`), which the map opens on, padded, no closer than
`DETAIL_ZOOM` (9) in `lib/map-style.ts`, so a single project shows its
town around it. Like any map it loads MapLibre and the index only when it
scrolls into view, and a click on a project opens its card (D52).

### Overlays

`config/overlays.json` registers every overlay, bottom to top (schema
`schemas/overlays.schema.json`). A new overlay is a data file and an entry
there, with no code change (P4):

| Key | Holds |
|---|---|
| `id`, `label` | The overlay's id, and its name in the layer list and legend |
| `data` | A TopoJSON file's path from the repo root, `library` for the projects in the index, or `analysis` for a choropleth the map computes from the results |
| `kind` | `fill`, `line`, `point`, `heat`, or `choropleth` |
| `style` | `--map-*` token names: `color`, or a `palette` for regions; `outline` and `width` for lines, fill edges, and choropleth edges; `opacity`; `radius` for points; `ramp` for heat or a choropleth, low to high |
| `legend` | `single` (one swatch with the label), `features` (a swatch per feature, by name), `steps` (a choropleth's steps, from its figures), or `none` |
| `regions` | A choropleth's region overlays, in order of preference |
| `alwaysOn` | Shown and not switchable: the projects |
| `selectable`, `facets` | Whether a feature can be picked as a region filter, and the facet a pick sets, by type (a facet id in `config/types.json` whose values are the features' ids) |

The registered overlays:

| Overlay | Data | Draws | Legend | A pick sets |
|---|---|---|---|---|
| Projects | `library` | The project layers above, always on | (the project legend) | — |
| Ecoregions | `geo/ecoregions.topojson` | Pale fills from a seven-color palette, edged in gray | Each ecoregion by name | `project.ecoregion`, `plant.usedInEcoregion` |
| Counties | `geo/counties.topojson` | Thin gray lines | One line | `project.county`, `plant.usedInCounty` |
| States | `geo/states.topojson` | Heavy black lines | One line | `project.state`, `plant.usedInState` |

The v1 *Plant use* choropleth is retired (D77): the Atlas's Halftone mode
shows where plants are used without a large region outweighing a dense
small one, and the registry holds only the projects and reference
boundaries. The `choropleth` kind stays one a registry may name
([below](#the-use-choropleth)).

`npm run validate` checks the registry (`overlayProblems` in
`lib/validate.ts`): its schema, unique ids, exactly one overlay with data
`library`, a data file that exists, a `facets` entry naming a type and one
of its facets, and a choropleth's `regions` as below.

The boundary overlays draw the same committed `geo/` files the build
derives geography from (P3, D41). Places stay derivation-only. Hardiness
zones join the registry once their data's terms are read
([spec](../spec/v1/map.md#open-questions)).

`build:map` turns the registry into the style: `prepareOverlays`
(`lib/overlays-load.ts`) builds each overlay's MapLibre layers and legend
from its tokens (`overlayLayers` and `overlayLegend` in `lib/overlays.ts`)
and writes them into the style's metadata (`plant-library:overlays`), and
writes each overlay's data to `site/public/map/overlays/<id>.json`, still
TopoJSON, keeping only each feature's `id` and `name`. A palette overlay's
features also get a color index (`pi`), chosen by greedy coloring over
shared arcs so no two neighbors match; the build fails if the palette is too
short for that. An unknown token name fails the build too.

The style itself names no overlay source, so nothing is fetched until an
overlay is switched on (P10). The map component shows a layer list (a
checkbox per overlay; the projects are checked and disabled) and a legend
for each overlay that is on. Switching an overlay on the first time fetches
its file, decodes it with `topojson-client` (loaded then too), and adds its
source and layers under the basemap's water, below any overlay higher in
the registry that is already on, so the registry's order holds whatever the
order of clicks; switching it off hides its layers. A page can open a map
with overlays on and the layer list hidden (`overlays` and `layerList` on
`MapView`).

A selectable `fill` or `line` overlay also gets two layers drawing its
picked regions (`pickedLayers`, filtered to the picked ids by
`pickedFilter`) and an unseen fill to pick by (`pickLayer`), so a line
overlay can be picked anywhere inside its regions. They take
`--map-selection` and `--map-selection-opacity`, as does the box filter's
own source and layers (`bbox`, `BOX_LAYERS`, over the overlays and under
the projects), which the Atlas's drawn area draws on too. What a pick does
is in [site.md](site.md#map-view) and, in the Atlas,
[site.md](site.md#spatial-filters). A map given `canPick` picks only from
the overlays it allows (the Atlas: States and Ecoregions), and with
`pickNoun` its disambiguator names each region by its tool (*State:
Washington*). Whenever the filters come to hold a region, the overlays
that hold it switch on.

The Atlas rings the projects a hovered row points at with a layer of its
own over every mark (`highlight`, `HIGHLIGHT_LAYERS`), unclustered, so a
project inside a cluster still shows; it takes `--map-highlight`,
`--map-highlight-radius`, and `--map-line-highlight`
([site.md](site.md#atlas)).

Overlay colors are the `--map-overlay-*` tokens: seven pale tints of the
accent hues for region fills, on which map labels hold 4.5:1, and the
outline, county, and state line colors and widths.

The style guide shows the map with the layer list, and a map with each
overlay on, with its legend.

### Drawn area

With `onArea` (the Atlas), the map's toolbar has *Draw area*, and *Clear
drawn area* while `area` holds one; `drawRequest` starts a drawing from
outside (the Filters rail). Drawing shows an in-canvas banner, *Click to
place corners · Double-click or press Enter to finish · Backspace undoes ·
Esc cancels*, with a **Polygon** / **Rectangle** toggle, *Finish* once
three corners are placed (for touch), and *Cancel*; its text lets clicks
through to the map, and what happens is announced politely. The map's own
events place corners, so a polygon is drawn while the map still pans and
zooms; double-click zoom is off while drawing, and in Rectangle mode drag
pan and box zoom are too. Region picks and project popups wait while
drawing. The rules are pure, in `lib/draw-area.ts` (D75):

- **Polygon:** a click adds a corner (`clickVertex`), unless it is within
  4 px of the last one (so the two clicks of a double-click add one) or 64
  corners are placed already (it then says to finish). Within 10 px of the
  first corner, once there are three, the pointer snaps to it and a click
  closes the loop; double-click or Enter closes it too (`finishDraft`, at
  least three corners not on one line, else it says so). Backspace removes
  the last corner; Escape cancels and leaves the active area as it was.
  Corners are kept as lon/lat and their screen positions recomputed at
  each step, so panning mid-drawing doesn't break the snap.
- **Rectangle:** a drag draws an axis-aligned box (`rectangleRing`; under 4
  px on either axis draws nothing), stored as its four corners like any
  polygon.

A closed ring goes to `onArea`; the page writes it to `area`
([site.md](site.md#atlas)) and passes it back as `area`, drawn with
`ringFeature` on the `bbox` layers.

### Halftone engine

`lib/halftone.ts` (pure, client-safe, no dependencies) turns the active
query's projects into a halftone dot density field (D76), which the Atlas
draws in [Halftone mode](#halftone-mode), with its legend and cells
([below](#halftone-legend-and-cells)). `binHalftone(projects, options)` takes
each project's key, location, project type, and matching plants (key,
quantity, form), and a zoom, encoding, and color mode:

- **Grid.** Projects bin into a pointy-top axial hexagonal grid in Web
  Mercator meters, by their projected coordinates alone, so the field
  never shifts while panning. The pitch (center to neighboring center) is
  22 px at the start of each tier; tiers are half a zoom level apart
  (`tierZoom`, 0 to 10), so the geographic pitch halves per zoom level
  (about 40 km on the ground at zoom 5 and 1.25 km at zoom 10, at 42°N)
  and the on-screen pitch stays between 22 and 31 px. The field re-bins
  only when the zoom crosses a tier.
- **Encoding.** `projects` counts a cell's distinct projects; `quantity`
  sums their matching plant quantities. A dot's radius is
  `r_min + (r_max − r_min) × √(v / v_max)`, so area tracks the value.
  `v_max` is the largest cell, except under `quantity` when the largest is
  more than twice the 98th percentile (nearest rank): then `v_max` is that
  percentile, larger cells draw at `r_max`, and the legend is marked
  `capped`.
- **Color.** `projectType` and `form` take each category's accent token
  from the inks the caller reads from `content.css`; `species` gives up to
  six selected species, in sorted key order, the accents blue, vermillion,
  green, purple, ochre, and magenta; `mono` draws every dot in
  `--map-halftone-neutral`. Anything without an ink (a species beyond the
  six or not selected, a plant with no form, an unknown type, a project
  with no plants under `form` or `species`) is the neutral `_other`
  category. Colors stay token names; `resolveInk` turns them into literals
  for the style.
- **Dots and rosettes.** A cell with one category draws one dot at its
  center, from `--map-halftone-radius-min` to `-max`. With 2–6 categories
  it draws a rosette: a pair, triangle, diamond, or pentagon ring, or a
  center and a ring of five, starting at the top (a pair at the left) and
  running clockwise in vocabulary order; in a six the largest category
  takes the center. Each slot has a fixed position and a largest size
  (4.25, 3.89, 3.39, 2.95, and 2.58 px for two to six dots, under
  `--map-halftone-rosette-max`) at which stroked neighbors just touch.
  Each sub-dot is sized on the cell scale up to its slot, with a 0.75 px
  knockout stroke. More than six categories keep the five largest and fold
  the rest into one `_other` dot. Everything a cell draws fits within half
  the pitch less 1 px, so no two dots overlap, in a cell or across cells,
  at any zoom of a tier.
- **Output.** A GeoJSON `FeatureCollection` of points with `cell`,
  `category`, `ink`, `color`, `radius`, `stroke`, and `value`, for one
  MapLibre `circle` layer; the cells (center, sorted project keys,
  quantity, value, and the categories drawn) for hover and drill-down;
  and the legend: `v_max`, `capped`, integer min / mid (a quarter of
  `v_max`) / max samples with their radii, the categories present with
  their totals, and the number of located projects.

`defaultEncode` and `defaultColor` give the spec's defaults: `quantity`
under plant filters, else `projects`; `species` for 2–6 species chips,
`form` under plant filters, else `projectType`. For 500 projects across the
three states, binning and GeoJSON take well under 50 ms.

### Halftone mode

The Atlas draws its projects as **Pins** (the project layers above) or as
the **Halftone** field, switched on the map's toolbar (D77):

- **Controls.** A *Map display* group, **Pins** | **Halftone**, and in
  Halftone a *Size* select (**Projects** or **Quantity**, the engine's
  `encode`) and a *Color* select (**Plant form**, **Project type**,
  **Selected species**, or **Single ink**; *Selected species* is offered
  once a species is selected). The page renders them into the toolbar
  through `tools` on `MapView`. Switching modes keeps the camera, the
  filters, and the overlays.
- **URL.** `map=halftone`, `encode`, and `color`, each written only when it
  differs from its default for the query and replacing the history entry,
  as the camera does (`halftoneView` and `withHalftoneView` in
  `lib/halftone.ts`). The defaults are the engine's (`defaultEncode`,
  `defaultColor`); an unknown value, or `color=species` with no species
  selected, falls back to the default.
- **Input.** `atlasHalftoneProjects` in `lib/map-data.ts` gives the engine
  each located project in the Projects panel, with its type and its
  matching plants: those of its plants in the Species panel (every plant
  it lists without a plant filter), each with the quantity listed and the
  plant's form.
- **Re-binning.** The page bins only in Halftone mode, and again only when
  the results, the encoding, the color mode, the selected species, or the
  zoom tier change; the tier is read when the map settles, so panning or a
  zoom within a tier never re-bins.
- **Layer.** `MapView` with `mode="halftone"` hides the project layers and
  shows `halftone-dots`, and sets the `halftone` source to the features
  the page passes. The layer sits over the overlays, roads, and
  boundaries, and under the place labels (whose halos keep them readable)
  and the drawn area; without a basemap, overlays go under it. The
  highlight ring still marks a hovered row's projects.
- **Tokens.** The style's `circle-color` is a `match` from each dot's ink
  token to that token's color, over every form, project-type, and species
  ink, with `--map-halftone-neutral` (black) for the rest; the stroke is
  `--map-halftone-stroke` (white). The radii are
  `--map-halftone-radius-min` (2.5 px), `--map-halftone-radius-max` (9
  px), `--map-halftone-rosette-max` (5.5 px), and the stroke width
  `--map-line-halftone` (0.75 px). `build:map` writes the inks by color
  mode (forms and project types from `content.css`'s accents, in
  vocabulary order; the six species inks), the neutral, and the radii into
  the style's metadata (`plant-library:halftone`, `HalftoneMeta`), which
  the page reads and hands to `binHalftone`, so colors stay token names
  until the style draws them.
- **Native range.** With a plant filter and exactly one species in the
  Species panel, the Atlas draws that species' native states
  (`nativeStates`) under the water and every mark, in either mode, so
  dots outside the tint show out-of-range planting.

### Halftone legend and cells

- **Legend.** `HalftoneLegend` (`site/src/components/ui/HalftoneLegend.tsx`)
  is a white box with a rule in the map's bottom corner, a `<details>`
  open on wide screens and closed on phones so it doesn't cover the map.
  It shows the graduated scale (the engine's min / mid / max samples as
  black dots at their radii, labelled with exact integers, the largest
  with its unit: `1`, `4`, `12 projects` or `25`, `250`, `1,400 plants`;
  `legendSampleLabels`), the color key (only the categories in the field,
  each a swatch and a text label; Single ink reads *All matching
  projects*), the sample-size line *Based on N matching projects entered*
  (`legendSampleLine`, D65, D67), and, when the quantity scale is capped,
  *Cells above N plants draw at the largest size* (`legendCapNote`).
- **The cell under the pointer.** `cellLookup` finds the binned cell from a
  point with the field's own pitch, so the whole hexagon is the target, not
  only its dots. `MapView` takes the page's `cells` handle (`at`, `tip`,
  `click`, by cell id) and its `legend`; a halftone cell also blocks
  region picking under it.
- **Hover table.** `CellTip` follows the pointer (and never takes it): the
  cell's projects, then a row per category, swatch and label, with plant
  quantities when the cell lists any and project counts otherwise
  (`cellBreakdown`; `cellSummary` gives the same as one line, *6 projects ·
  420 Tree · 310 Shrub · 180 Grass or grasslike*).
- **Click drill-down** (`cellDrillDown`, D78). Below tier 8
  (`CELL_ZOOM_BELOW`), a cell holding more than six projects
  (`CELL_LIST_MAX`) at more than one location zooms in one tier on the
  cell. Any other cell opens `CellPopover`: the hover table and the cell's
  projects by name, each a link to its page with its type, place, size, and
  matched quantity (`projectFacts` in `lib/map-data.ts`, shared with the
  Pins popover); the Atlas opens each in its Project modal
  ([site.md](site.md#detail-modals)).

### The use choropleth

No registered overlay is a choropleth since the v1 *Plant use* overlay
was retired (D77); the kind stays one a registry may name, tested with the
fixture registry (`tests/fixtures/overlays/`), and drew as follows.
`plant-use` was a `choropleth` overlay: it has no data file, and its layers
(`choroplethLayers`, a fill and an edge per region overlay) draw over the
sources of its `regions`. Validation requires each to be a fill or line
overlay with a TopoJSON file, below it in the registry. When it is on, the
map draws by the first of its regions that is on, else the last (states),
loading that overlay's source if needed without showing its own layers
(`activeRegion`); the layers over the other regions are hidden.

The figures come from the page (`use` on `MapView`): in the map view, with
plants in the results, `regionUse` in `lib/map-data.ts` counts the drawn
projects listing a matching plant by the region each is in (the overlay's
project facet), with their matching quantity. A region is colored by its
projects, so the sample size is the figure. `choroplethSteps` turns the
largest count into whole-number steps, one per count while they fit the
ramp, else equal intervals, the darkest step to the highest count;
`choroplethPaint` draws only the regions with a count, each in its step.
The ramp is `--map-choropleth-1` to `-3` (the content scale's first three
steps, on which map labels hold 4.5:1), at `--map-choropleth-opacity`,
edged in `--map-choropleth-outline`. The legend gives the steps ("1
project", "2–3 projects"), the projects behind the figures, and the note
that the library reflects the projects entered; without plants in the
results it says to search or filter for plants. Maps not given `use` (the
detail pages' and the workspace's) leave it out of the layer list (D67).

## Where the rules live

`lib/map-style.ts` (the style, client-safe), `lib/halftone.ts` (the halftone field, tested in `tests/halftone.test.ts`: binning, tiers, both encodings and the cap, color assignment, rosette layouts, no overlapping dots for 500 generated projects at zooms 4–10, and the benchmark; and the Atlas's display parameters, tested with what the engine reads from a query and the spec's cases in `tests/atlas-halftone.test.ts`; the legend's labels, cell breakdown, lookup, drill-down, and the 3-project cell's popover in `tests/halftone-cells.test.ts`), `site/src/components/ui/HalftoneLegend.tsx` (the legend and cell readouts), `scripts/atlas-cells.ts` (where the built-site checks click a cell), `lib/draw-area.ts` (drawing
an area, tested in `tests/draw-area.test.ts`), `lib/map-data.ts` (what the
map view draws and what is in view, tested in `tests/map-view.test.ts`), `lib/map-style-load.ts` (reads
the tokens), `config/overlays.json`, `lib/overlays.ts` and
`lib/overlays-load.ts` (the overlays, the choropleth's steps and paint), the overlay checks in
`lib/validate.ts`, `lib/glyphs.ts` and `lib/glyph-fonts.ts`,
`scripts/build-map.ts`, `scripts/basemap.ts`,
`site/src/islands/MapView.tsx`, `site/src/styles/tokens/map.css`, and
`tests/map.test.ts`, which fails if a color in the style isn't a token,
checks the halftone layer's place in the layer order, its inks, stroke,
and radii from tokens, every ink at 3:1 against `--map-land`, and that fifty and 500 generated projects across WA, OR, and CA cluster at
zooms 4–7 with every project drawn once and no two marks overlapping (D79), and `tests/overlays.test.ts`, which checks the registry,
that a fixture overlay (`tests/fixtures/overlays/`) reaches the layer list
with no code change, that overlay colors are tokens, that selectable
overlays carry the pick layers, and that neighboring ecoregions differ.
`tests/overlays.test.ts` also checks the choropleth's validation, layers,
steps, and paint, and labels on its steps.
`tests/region-filters.test.ts` checks that picking and the box give the
same URL state as the tree. `tests/map-view.test.ts` also checks what the
detail pages' small maps draw and open on, and their map links.

## Extending

A new map color or size is a `--map-*` token in `map.css`, read by
`buildMapStyle`; a new form or project type gets its halftone ink from its
`content.css` accent. A new overlay is a TopoJSON file (with `id` and `name` on
each feature) and an entry in `config/overlays.json`; with `selectable` and
`facets` its regions can be picked as filters, with no code; a longer palette is
more tokens in its `palette`. A new region overlay joins a
choropleth by adding its id to the choropleth's `regions`. A new basemap layer is a layer in
`buildMapStyle` over the Protomaps schema's source layers. A label weight
needs a name in `WEIGHT_NAMES`; `build:map` then writes its glyphs. A
street-level map is a higher `basemap.maxZoom`.

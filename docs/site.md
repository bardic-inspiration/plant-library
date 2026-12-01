# Site

## Purpose

The static site: the Plant Atlas, where what was planted where is read
across every project at once, and the pages of each plant, project, and
palette, linked to each other (P4, P7, P10).

## Behavior

### Pages

| Route | Content |
|---|---|
| `/` | The Plant Atlas: filters, map, and the Projects and Species panels |
| `/map/` | The v1 Library map view, until A6 redirects it to `/` |
| `/plant/<id>/` | Plant detail page |
| `/project/<id>/` | Project detail page |
| `/palette/<id>/` | Palette detail page |
| `/workspace/` | The palette workspace |
| `/compare/` | Two plants, or two regions, side by side; not in navigation |
| `/contribute/` | The contribution forms and My submissions ([submissions.md](submissions.md#forms)) |
| `/print/` | Print view: a plant schedule or plant cut sheets; not in navigation |
| `/about/` | What the library is, the source registry, licenses, image credits, contributors |
| `/styleguide/` | Every component state; not in navigation |
| `/404.html` | Not found |

The top bar lists Library (the Atlas at `/`), Map, Workspace, Contribute, and About, until A6 streamlines it.

### Index

`site/public/library.json` holds the facet list (every facet of every type
that has values, plus one per tag key, values in vocabulary order) and one
lean record per entry: key, name and styled name parts, summary, URL,
thumbnail (the pinned image), facet values, tags, refs, back-refs, sort
keys, search text, and card fields, and a plant's synonyms, so the browser
matches list text to plants as validation does. It also holds
`listLimit`, the most lines a workspace list may hold. Only types the site
builds pages for are indexed (`hasPages`, D35); projects and palettes are,
with their card fields. Full entries
of every type are at
`site/public/data/<type>/<id>.json`, for later exports and the workspace;
each plant's and project's detail view, which its modal loads, is beside it
as `<id>.view.json` ([Detail modals](#detail-modals)).

### Atlas

`/` is the Plant Atlas (`site/src/islands/Atlas.tsx`): one island that
loads the index once and evaluates Projects and Species together from one
query, so every filter updates both panels and the map in lockstep (P3).
The page is a frame the height of the window under a compact top bar, with
no footer and no page scroll (`app` on `Base.astro`).

- **Layout from 64rem:** three panes. The **Filters** rail on the left
  (`--atlas-filters-width`, its own scroll) holds the search, the active
  chips with *Clear all*, and the filter tree; *Hide filters* collapses it
  to a slim *Filters* tab, with the active filter count, that opens it
  again. The **map** fills the center (at least `--atlas-map-min`). The
  right rail (`--atlas-results-width`) holds the **Projects** panel over
  the **Species** panel, both always shown, each with a sticky header (its
  label, its live count, a sort, and a height toggle) and its own scroll.
  The toggle expands its panel over the rail, leaving the other its header;
  pressing it again shares the rail evenly.
- **Layout below 64rem:** the same parts are three full-height screens,
  **Filters**, **Map**, and **List**, switched by a bottom bar (each target
  at least `--hit-size`). The Filters tab carries the active filter count,
  the List tab the project and species counts. The Filters screen ends in a
  sticky bar with the live counts ("16 projects · 30 species") and buttons
  to the Map and List screens. The List screen's sticky switcher shows
  **Projects (n)** or **Species (n)**. The map opens on the Map screen.
  A hidden screen is only hidden (`visibility`), so switching never resets
  filters, a list's scroll, or the camera.
- **Opening state:** every project drawn on the map, framed to the three
  states, with no filters; the Projects panel lists every project by name,
  and the Species panel every species used on a project, most used first.
- **The query** (`lib/atlas-query.ts`, D71): spatial filters (`geo.state`,
  `geo.ecoregion`) and project facets narrow the projects; plant facets and
  explicit species narrow the species. Without a plant filter, the species
  are those the projects list, each with its projects and total quantity
  over them. With one, a project passes when it lists a matching species
  (with several explicit species and *Match all*, every one), each project
  carries its matched species and quantity, and the species' figures count
  only the passing projects; matching species no passing project lists stay
  in the Species panel, beneath the used ones, at `0 projects · 0 plants`.
  Values in a facet are ORed, facets ANDed, and a missing value never
  matches. Unsourced names never count.
- **Drawn area** (`area`, `lib/spatial.ts`, D74): one polygon, held as
  `area=<lon>,<lat>;<lon>,<lat>;...` with each coordinate rounded to 4
  decimals (about 10 m) and no repeated closing vertex; a rectangle is its
  four corners. A project passes when its location lies inside the polygon
  or on its boundary (`pointInPolygon`: a bounding-box reject, then the
  even-odd ray-casting rule, so a self-crossing polygon's doubly-wound
  parts are outside); a project with no location never does, and plants
  pass through their projects. The area ANDs with `geo.*` and every other
  filter, and the facet counts follow it. A ring with fewer than 3 or more
  than 64 vertices, a coordinate that isn't a number or is out of range, or
  no area at all is dropped on parse, as is any `area` that doesn't parse.
  A legacy v1 `bbox=w,s,e,n` becomes the equivalent rectangle when no
  `area` is given and is never kept itself. Drawing, showing, and clearing
  it are under [Spatial filters](#spatial-filters).
- **Reference palette** (`palette`, `lib/palette-match.ts`, D82): a
  comparison lens over the projects. The reference is a saved standard
  (`palette=palette/<id>`), another project's list
  (`palette=project/<id>`), or the selected species (`palette=custom`,
  which then serves as the palette and no longer filters the panels). Let
  `S_R` be the palette's distinct library species and `S_P` a project's:
  *Contains* (`paletteMode` omitted, the default) is `|S_P ∩ S_R| / |S_R|`,
  *From palette* (`from`) is `|S_P ∩ S_R| / |S_P|`, and *From palette by
  quantity* (`from-qty`) is the shared species' plants over all the
  project's plants. A project passes when its exact percentage meets
  `paletteMin` (an integer 1–100, 75 when none is given), compared without
  rounding. A species listed at several sizes counts once, its quantities
  summed. Unsourced names, and refs to plants the library lacks, count on
  neither side and are reported as skipped. A palette with no species, or a
  ref that names no palette or project, matches no project; a project with
  no species (or, in `from-qty`, no quantities) has no percentage.
  *Include cultivars & varieties* (`paletteCultivars=1`) counts a plant
  with a species epithet (cultivar, variety, subspecies, or a named hybrid
  like *Salix* × *sepulcralis*) as its genus and species, on both sides;
  a plant with none (*Rosa* 'Radrazz') still matches only itself. While a
  palette is active each project row carries its match (shared species,
  the fraction, the percentage), each species row whether it is in the
  palette, and the Projects panel sorts by palette match (percentage high
  to low, then shared species, then name) unless a sort other than Name
  was chosen. A reference project is returned apart as the anchor, with
  its own match, whatever the other filters, and never among the
  matches. The palette ANDs with every other filter, and the facet counts
  follow it. Palettes themselves are never Atlas results: the panels show
  only Projects and Species, and the Atlas map has no palette layer. The
  control, the rows' figures, the modal's comparison, and the map's
  anchor are under [Reference palette control](#reference-palette-control).
- **Search and filters** (`lib/atlas-search.ts`, D72): one combobox above
  the tree suggests, grouped, **Combined filters**, **Species**,
  **Projects**, **Regions**, **Traits & Types**, and **Standard palettes**.
  A species adds `species=<key>`; a region or trait checks its value; a
  project opens it in the [detail modal](#detail-modals) (`detail`). A combined suggestion reads several
  filters typed together, so "grasses in Washington" is one pick that
  checks Form: Grass or grasslike and State: Washington (`combinedSuggestion`,
  D73). Enter without a suggestion searches all text (`q`), narrowing
  species, projects, or both by what it matches, shown as a `Search:`
  chip. The tree has Spatial (State, Ecoregion, and Drawn area), Reference palette ([its control](#reference-palette-control)), Species, Projects, and Tags,
  each value with the count checking it would give: projects for spatial
  and project facets, used species for plant facets.
- **Rows** carry facts only. A project row: its name (opening the
  [detail modal](#detail-modals); a modified click opens its page), its type with the type's accent dot (hollow when
  proposed), its place, client when there is one, and size in acres, and,
  with a plant filter, its matched species and their quantity ("3 matched ·
  2,210 plants"). Sorts: Name A–Z (default), Matching quantity (with a
  plant filter), Size, Completed year, and Plant taxa count. A species row:
  its common name and styled botanical name (opening the detail modal
  likewise), its form
  badge, and its projects and plants over the Projects panel. Sorts: Most
  projects (default; ties by quantity, then name), Total quantity,
  Botanical name, Common name, and Height. Each panel draws its first 100
  rows, then *Show all*. With no matching projects the Projects panel says
  so with *Clear filters*, and the map stays.
- **Map** (`MapView` with `fill`): the Projects panel's located projects,
  clustered, colored by type, hollow when proposed, and with a plant filter
  sized by matched quantity (`atlasMapResults` in `lib/map-data.ts`).
  Hovering or focusing a project row rings its project; a species row rings
  every passing project that lists it (`projectsListing`); a pointer on a
  project mark highlights its row. A project mark opens a concise popover
  (name, type and place, size, matched quantity under a plant filter, its
  palette match under a reference palette, and *Open details*, which opens
  the project in the detail modal). The layer list and legends float
  over the map behind an *Overlays* button, on a toolbar with the *Map
  display* switch, *Draw area* (and *Clear drawn area* while there is
  one); the panel opens below the toolbar however many rows it wraps to.
- **Pins | Halftone:** *Halftone* draws the projects as the halftone dot
  density field instead of pins, with *Size* (Projects or Quantity) and
  *Color* (Plant form, Project type, Selected species, or Single ink)
  beside it, defaulting by the query: Quantity and Plant form under a plant
  filter, Selected species with 2–6 species chosen, else Projects and
  Project type ([map.md](map.md#halftone-mode)). With a plant filter and
  exactly one species in the Species panel, its native states are tinted
  under the marks in either mode. In Halftone the legend sits in the
  map's bottom corner (open on wide screens, closed on phones), a cell's
  table follows the pointer, and a click on a cell lists its projects or
  zooms in a tier ([map.md](map.md#halftone-legend-and-cells)).
- **Spatial scope is explicit:** panning and zooming write `center` and
  `zoom` to the URL and change nothing else; only a filter changes the
  results.
- **URL state:** `parseAtlasQuery` and `serializeAtlasQuery`, canonical
  (keys and values sorted, defaults left out): `q`, `species`, `match`,
  `plant.*`, `project.*`, `tag.*`, `geo.state`, `geo.ecoregion`,
  `sortProjects`, `sortSpecies`, `area` (canonical, from `bbox` too),
  `overlays` (the overlays switched on), `map=halftone`, `encode`, and
  `color` (each only when not its default), `center`, and `zoom`,
  `palette` with `paletteMin` (always written), `paletteMode` and
  `paletteCultivars=1` (when not their defaults; none kept without a
  valid `palette`); `detail` passes through. A filter, a
  chip, a sort, or a suggestion pushes a history entry; search text, the
  camera, overlays, and the map display replace it; Back and Forward
  restore the query.
- **Without JavaScript** the page lists every project and every used
  species, linking their pages, with a note that the map and filters need
  JavaScript. **Without WebGL** the filters and both panels work as ever,
  and the map pane says the map can't be drawn and that State and Ecoregion
  still filter by place.

#### Spatial filters

State, Ecoregion, and Drawn area set the spatial scope, and each active one
shows in three places at once: drawn on the map in the selection style, as
a removable chip at the top of the Filters rail, and in the URL (D75).
County, Place, and Climate class stay post-v1.0.0: their derivation is
built, and each becomes a filter tool by configuration once it has a
cleared boundary layer (`geo/`, `config/overlays.json`).

- **State and Ecoregion** work alike from the rail or the map. Clicking a
  region of the States or Ecoregions overlay, when it is on, toggles its id
  in `geo.state` or `geo.ecoregion`, as checking it in the rail does; the
  Counties overlay can't be picked in the Atlas. With both overlays on, a
  click asks which region it meant in a popover, top overlay first
  (*Ecoregion: Puget Lowland* / *State: Washington*). A region with no
  projects in the library changes nothing and says "No projects in this
  region." for a few seconds. Whenever the filters come to hold a state or
  an ecoregion, from the map, the rail, a suggestion, or a link opened, its
  overlay switches on so the pick shows; that isn't written to `overlays`,
  which keeps only the reader's own choices, since the filters bring it
  back. Values in one tool OR; tools AND, with each other and with the
  drawn area.
- **Drawn area:** *Draw area*, on the map's toolbar or in the rail's Drawn
  area section (which switches a phone to the Map screen), draws one on the
  map, by the rules in [map.md](map.md#drawn-area). A finished drawing
  replaces the active area; a cancelled one keeps it. The rail's section
  also says what is active (its corners and extent), with *Clear drawn
  area*; and, for the keyboard, *Use current map frame as drawn area*,
  which makes a four-corner area of the map's bounds, and west, south,
  east, and north inputs (*Use these edges*; a missing, out-of-range, or
  inverted edge is refused with the reason). Either is a static area:
  moving the map afterward doesn't move it. The chip reads *Area: drawn
  polygon*. Each change pushes a history entry.

`npm run e2e` (`scripts/e2e.ts`) walks the built site at 1280×800 and
360×740: Flagship Task 1 (search "vine maple", pick it) and Task 2 (search
"grasses in Washington", pick the combined suggestion) must each finish in
at most three interactions from a cold load (on a phone, the Filters tab
counts as one), with the panel counts and the projects drawn equal to
`queryAtlas` for the same query; and a pan and zoom must change only
`center` and `zoom`, leaving both panels' rows and counts as they were. The spatial walkthroughs
pick Washington on the map (States on), check Puget Lowland in the rail
(and find the Ecoregions overlay switched on), draw a polygon along the I-5
corridor with a stray corner undone (closed by snapping to the first corner
on a desktop, by Enter on a phone), reload it, cancel a second drawing with
Escape, clear it, drag a rectangle, and make an area from the frame with
the keyboard and pan after; each ends on the URL, chip, and counts
`queryAtlas` gives, and drawn corners must land within a few pixels of the
clicks.
`npm run a11y` checks the Atlas opening, filtered, searched, and
zero-project states at 1280×800 (and with Overlays open) and 360×740 (each
of Map, Filters, and List with Projects and with Species), and with a
state, the Ecoregions overlay, and a drawn area active, also while
drawing; and that no page scrolls sideways.

### Detail modals

A plant or project opens in a modal over the live Atlas
(`site/src/components/ui/DetailModal.tsx`, D80), so the map, the filters,
and both panels stay mounted under it and closing it leaves the camera,
filters, and panel scroll as they were.

- **What opens one:** any link carrying `data-detail` with an entry key: a
  Projects or Species row, the Pins popover's *Open details*, a project in
  a halftone cell's popover, a project picked in the search, and a link
  inside the modal. A click with a modifier key, or a middle click, follows
  the link's own `href`, the standalone page.
- **The dialog:** a native `<dialog>` opened with `showModal()`, labelled by
  its heading. Below 64rem it fills the window; from 64rem it is a centered
  sheet (`--modal-max-width`, at most the window less `--modal-inset`) with
  a 1px black border, square corners, and a dimmed backdrop
  (`--modal-backdrop`). Its header is sticky and its body scrolls on its
  own. The header has the title (a plant's common name over its styled
  botanical name; a project's name over its place), the form badge or the
  project type with its accent dot, *Open in new tab* (the standalone page,
  `target="_blank" rel="noopener"`), and *Close* (×, at least `--hit-size`).
- **Focus:** on opening, and on each step to another entry inside it, focus
  goes to the entry's heading and the body returns to its top. Tab and
  Shift+Tab wrap inside the dialog. On closing, focus returns to the link
  that opened it, or what had focus for a search pick; a map popover's
  link, gone with its popover, gives way to the map.
- **Closing:** Escape, a click on the backdrop, and *Close* all close it
  the same way as Back. Escape works wherever focus is: the dialog's own
  `cancel` (Escape with focus outside its content, as when the control that
  had it is gone) closes it through the Atlas too.
- **URL and history** (`site/src/lib/detail.ts`): the modal is
  `detail=plant/<id>` or `detail=project/<id>`, beside every other
  parameter, which it doesn't change. Opening it pushes a history entry,
  and so does each step to another entry inside it; each entry records its
  depth in `history.state`. Back steps out one entry at a time; Escape,
  the backdrop, and *Close* go back past all of them at once, to the Atlas
  entry the reader left. A URL that opens with `detail` (shared, bookmarked,
  or reloaded) first gets the same URL without `detail` under it, so Back
  or *Close* reveals that Atlas rather than leaving it. A `detail` that
  isn't a plant or project key is ignored. `detail` isn't a result
  parameter: opening or closing the modal never re-runs the query.
- **Loading** (P10): the header draws at once from the index record; the
  body waits for the entry's detail view, `data/<type>/<id>.view.json`
  (below), fetched only when a modal opens and kept in memory for the
  session, so reopening an entry is instant. While it loads, a skeleton
  stands in (`aria-busy`); if it fails, an alert says so with *Retry* and a
  link to the full page. A failed load isn't cached.
- **One source with the standalone pages** (P3, D81): `lib/detail-view.ts`
  builds a plant's or project's detail view (`plantView`, `projectView`):
  every fact the detail shows, formatted once (labels, units, totals,
  links), as plain JSON. The [plant](#plant-page) and
  [project](#project-page) pages render it at build, and `build:index`
  writes it beside the entry for the modal. Both render it through the same
  section components (`site/src/components/ui/DetailView.tsx`: the actions
  bar, gallery, traits, Used on, companions, sources, facts, schedule, list
  summary, compatibility, field notes), so a figure or its wording can't
  differ between the modal and *Open in new tab*. *Entry as JSON* still
  downloads the entry as stored, `data/<type>/<id>.json`.
- **Links in a detail** carry their standalone `href` and, for the modal,
  one of two data attributes. `data-detail` (a project a plant is used on,
  a companion, a related plant, a schedule or compatibility plant, a field
  note's project) opens that entry in place. `data-atlas` (a trait or fact
  value, a state total, *Filter Atlas to this species*, *Use plant list as
  reference palette*) holds an Atlas action as a query string
  (`atlasParams` in `lib/atlas-query.ts`); its `href` is `/` with that query.
  In the modal a plain click on an action closes the modal, going back as
  *Close* does, then merges the action into the Atlas it lands on
  (`mergeAtlasParams`) as a new history entry, so the map, the other
  filters, and the panels' scroll stay, and Back returns to the Atlas as
  it was before the action. Merging adds: a species joins the selection, a
  value joins its filter (one already checked stays), and `palette` is set.
- **Back breadcrumb:** after a step inside the modal, the body starts with
  *← Back to {entry}*, the entry the step came from (kept in
  `history.state`), which goes back one entry as Back does.
- **Plant modal:** the actions bar (*Filter Atlas to this species*, *Print
  cut sheet*, *Entry as JSON*, then *Add photo*, *Suggest an edit*, *Add
  field note*); the other common names, synonyms, summary, and
  conditions; the gallery; the description; *Used on* with its compact map
  (the [plant page's](#plant-page) figures: projects, quantities, years,
  totals by state, each state opening the Atlas on the species in that
  state, the outside-native-range note, totals by completion year);
  *Often planted with*; the traits table; in palettes and related plants;
  sources and further reading; field notes. Its sections are `h3`s under
  the modal's `h2` title.
- **Project modal:** the actions bar (*Use plant list as reference
  palette*, *Schedule as CSV*, *Print schedule*, *Entry as JSON*, then *Add
  photo*, *Suggest an edit*); summary and description; the facts table
  (State and Ecoregion set `geo.state` / `geo.ecoregion`; architect,
  client, type, status, place, and county set their `project.*` filter);
  the location map; the plant schedule, each plant opening in place; the
  list summary; the compatibility panel; field notes. *Use plant list as
  reference palette* writes `palette=project/<id>`, which the
  [Reference palette control](#reference-palette-control) reads. While a
  reference palette is active, the palette comparison sits directly above
  the schedule: *Compared with {palette}*, the project's match (the
  percentage, the fraction, and a hairline bar), names not in the library
  that don't count, and *Missing from project (n)*, a closed disclosure
  listing the palette's species the project lacks, each opening in place;
  and each schedule row whose plant is in the palette carries an `In
  palette` badge (`site/src/components/ui/PaletteComparison.tsx`).
- **Checks:** `tests/detail-modal-dom.test.ts` and
  `tests/detail-view.test.ts`; `npm run e2e` opens modals from both panels,
  the Pins popover, and a halftone cell, steps into a schedule species and
  back, closes, and requires the exact URL, the panel's scroll, and no page
  load; compares a Plant modal's traits, sources, and usage figures with its
  standalone page; and applies each kind of Atlas action. `npm run a11y`
  checks an open Plant modal (over `geo.state=WA`, as a shared URL gives
  it) and an open Project modal at 1280×800 and 360×740.

#### Reference palette control

The Filters rail's Reference palette section
(`site/src/components/ui/AtlasPalettePicker.tsx`, D83) sets the
[reference palette](#atlas) as a sentence:

- **Reference palette:** a dropdown of *None*; **Saved standards**, every
  palette in the library with its count of library species ("Rain garden
  cell (4)"); **Ad hoc**, *Selected species (n)*, offered once a species is
  selected; and **A project's plant list**, every project. A pick keeps the
  mode, threshold, and cultivars already set, else starts at *Contains*,
  75%, cultivars off.
- **Match:** the mode (*Contains at least*, *From palette, by species, at
  least*, *From palette, by quantity, at least*) and a threshold, a number
  from 1 to 100 (rounded and clamped; committed on Enter or leaving the
  field), with **25% 50% 75% 100%** preset buttons (the active one
  pressed). Then *Include cultivars & varieties*, and a line saying what the
  palette resolved to ("7 species in the library; 1 name not in the
  library left out", or that no project can match).
- **Or import a CSV schedule as the palette:** a file with a "Botanical
  name" column, as *Schedule as CSV* writes it, read with `linesFromCsv`
  (`paletteFromCsv` in `lib/palette-match.ts`). Its library species replace
  the selected species and become the palette (`palette=custom`); a status
  says how many species it held and how many names the library lacks. A
  file with none of the library's species, or no "Botanical name" column,
  changes nothing and says why.
- **Chip:** `Palette: Rain garden cell ≥ 75%` in *Contains*, `Palette: ≥
  75% from Rain garden cell` in *From palette* (with "(by quantity)" in
  `from-qty`), and ", with cultivars" when they are included; a project's
  palette is named by the project, the selected species as *Selected
  species*. Removing it clears all four parameters.
- **Project rows:** each matching row adds its match, **86%** (12/14
  palette species), (11/12 project species) in *From palette*, or (950/1,000
  plants) by quantity, over a hairline bar as long as the percentage
  (decorative; the text carries the figure). Percentages are whole, never
  shown as 100% or 0% unless exactly that (`formatPercent`). The sort reads
  *Palette match* in place of *Name A–Z*; choosing it keeps the default
  sort in the URL.
- **Reference project:** with `palette=project/<id>`, that project is
  pinned above the list, shaded, tagged `Reference`, with its own match,
  whatever the other filters; the header adds *Reference + N matching
  projects* and the count stays N.
- **Species rows:** each palette species carries an `In palette` badge.
- **Map:** only the matches are drawn, in Pins and Halftone alike; a pin's
  popover adds *Palette match: 86% · 12/14 palette species*. The reference
  project is drawn too, with a ring in the selection color
  (`--map-selection`, the `project-selection` layer) and *Reference
  palette* in its popover; it never enters the halftone field.

`tests/palette-ui.test.ts` and `tests/palette-ui-dom.test.ts` check the
figures, chip, URL writing, CSV import, map lines, control, rows, and
modal comparison. `npm run e2e` picks a saved standard in the rail, the
50% preset, and cultivars; uses a project's list from its modal, then
25%; and checks the URL, chip, counts, drawn projects (the anchor
included), row figures in palette order, the pinned `Reference` row and
header, a Project modal's comparison and *Missing from project* list,
the schedule's `In palette` badges, and a pin's match in its popover.
`npm run a11y` checks a saved standard with cultivars, a project's list
as the palette, and a Project modal compared with it, at 1280×800 and
360×740.

### Library (v1)

`site/src/islands/Library.tsx`, the v1 Library, now serves only `/map/`
until A6 retires it; its list view at `/` gave way to the Atlas. The
sections below describe it as it stands. It loads the index once
(revalidating) and filters in memory.

- **Search:** MiniSearch, prefix and light fuzzy matching, all terms
  required. Botanical name, common names, synonyms, and trade name weigh
  three times the summary, family, tags, and description. "Berberis" finds
  the Mahonias through their synonyms. A project is found by its name,
  landscape architect, client, or place (its place and county names). With
  search text, a Relevance sort is offered.
- **Filter tree** (`lib/filter-tree.ts`, rendered by
  `site/src/components/ui/FilterTree.tsx`): the types, each with its
  facets (grouped as `config/types.json` groups them), then the Tags, then
  values with counts. With more than one type indexed, a type is a checkbox
  for the type filter, with its count, beside a disclosure holding its
  facets. Every node opens and closes from a disclosure button
  (`aria-expanded`), and a facet's values are a list labelled by it. When
  the tree first shows, from the page's URL, the nodes holding a selected
  value start open, down to the facet, and so does a checked type, or the
  only type when one is indexed (`openAtStart`). From then on, only a
  node's own disclosure opens or closes it, and only that node: checking or
  unchecking a type or value, a chip, a pick on the map, and Clear all
  filters never open or close a node. A node keeps its state while a node
  around it is closed. Values in a facet combine as OR,
  facets as AND, and an entry missing a value never matches. A value's
  count is the result size with that value checked given the other facets'
  selections. Active filters show as removable chips; with more than one
  type indexed, a type's facet names its type ("Project type: Streetscape").
- **Facet kinds** (`lib/facets.ts`): `value` (a field's value or values),
  `range` (buckets; a range matches every bucket it overlaps, so a 3–10 ft
  shrub is in "3 to 6 ft", and a single figure, such as a project's acreage,
  is in the bucket that holds it), `zones` (a plant matches each half zone its
  range contains), `months` (bloom months, wrapping the year), `pairs`
  (`region:rating`).
- **Facet labels:** a value in a vocabulary takes its label and order from
  it. A facet with `labels` takes them from a boundary layer (`counties`:
  "King County, WA", `places`: "Portland, OR", `ecoregions`: "Puget
  Lowland") or from the entries its values name (`entries`), in label order.
  Other values are their own labels, in alphabetical order.
- **Project facets:** Type, Status, Completed (year buckets), Size (acres),
  Budget, Cost per acre, Landscape architect, Client, Location (state,
  county, place, ecoregion, hardiness zone), and Uses plant. A facet with no
  values is left out of the index, so Client, Budget, and Cost per acre
  (blank in every fixture) and Hardiness zone (not derived, D33) don't show.
- **Palette facets:** Site conditions: Sun, Moisture, and Drainage, from the
  values the palette's `site` states.
- **Cross-type filters:** *Uses plant* (a project facet) narrows projects to
  those whose lists ref the chosen plants. *Used in* (a plant group: state,
  county, ecoregion, and *On a project*, by project name) narrows plants to
  those a project in the region, or a chosen project, lists by ref. And the
  project facets reach plants through their projects (D39): a plant meets
  the project filters when one project that lists it meets all of them, each
  project checked as a whole. So "trees used on streetscape projects in King
  County" is Type = Plants, Form = Tree, Project Type = Streetscape, County =
  King County, WA, and a tree only on a King County park stays out. Without
  a Type, a project filter shows the projects and the plants on them. A
  project value's count is the results it would leave, plants counted
  through their projects. Unsourced text never counts. `crossFilters` in
  `config/types.json` sets which types reach which, and through what path
  (plants: `{ "project": "derived.use.projects" }`); the index carries the
  linked keys as each record's `links`.
- **Sort:** every type's sorts from `config/types.json`; missing values go
  last; ties fall back to name.
- **URL state:** `lib/filter.ts`. Search is `q`, a filter is its facet key
  repeated per value (`plant.sun=shade&plant.sun=part-shade`), then `sort`.
  The page is the view (D46): an old `view` parameter is dropped. Unknown
  parameters are kept, so the map's `center` and `zoom` survive the list
  view. Checking a value pushes a history entry; typing replaces it.
- **View switch:** List and Map, beside the count, link the same query
  string to `/` (now the Atlas, which reads the facet parameters it shares)
  and `/map/` (`viewUrl`).
- **Layout:** the tree is a sidebar from 64rem; below that it sits closed
  behind a Filters button. Every page keeps the scrollbar's room
  (`scrollbar-gutter: stable` on `html`), so the sidebar doesn't shift as
  filtering makes the page shorter or longer than the window.
- **Cards:** a plant card shows its pinned image (none, and no
  placeholder, when it has none), botanical name, primary common name, form
  badge, a Native badge, height and spread, hardiness, sun and moisture as
  labelled icons, and a twelve-cell bloom strip with a text alternative.
  A palette card shows its name, "Palette" with its place when its site has
  a location, its plant count (distinct refs plus distinct unsourced names,
  as a project card counts them), sun and moisture as labelled icons, and
  drainage and a stated zone as text, or "No site conditions".
- **Add to list:** every card the island draws ends with an *Add to list*
  button for the workspace's current list: a plant adds a line (once; a
  plant already on the list says so), a project or palette adds its whole
  list, line by line, from its full entry. A status beside the button says
  what happened and links the workspace. The static list, without
  JavaScript, has no button.

### Map view

`/map/` is the same island (`Library` with `view="map"`): the search,
filter tree, chips, sort, and URL state above, with the results drawn on the
map ([map.md](map.md)) instead of listed. The map component is imported only
on this page.

- **Projects** in the results are points, clustered when zoomed out, colored
  by type, filled when constructed and hollow when proposed. A point opens a
  popup with the project's card, linking its page.
- **Palettes** whose site has a location are points of their own kind: a
  dark disc with a light center, unclustered, over the projects, opening a
  popup with the palette's card. A palette with no location is counted
  among the results the map can't place (D55).
- **Plants** have no location of their own: with plants in the results, the
  map draws the projects whose lists ref a matching plant, among those that
  meet the query's project filters, each sized by the quantity of matching
  plants it lists (the popup gives the figure). With exactly one plant in
  the results, the states it is native to are drawn with a legend, or a note
  says no native range is recorded (D47, D48). `mapResults` in
  `lib/map-data.ts`.
- **Results in view:** a panel beside the map lists the results in view in
  card form (projects drawn in the bounds, plants with a drawn project in
  them) and follows the map when it settles. Results the map can't place
  (plants on no drawn project) are counted under it, with a link to the list
  view. Below 64rem the panel is a sheet fixed to the bottom of the screen
  that pulls up over the map.
- **Region filters:** with a selectable overlay on (ecoregions, counties,
  states), clicking a region toggles it as a filter value, exactly as the
  tree would, and the regions the filters hold are drawn in the selection
  color. The value goes on the first of the overlay's `facets` that offers
  it, the project facet in the registry, which also reaches plants through
  their projects (D39); a second click, or the chip, removes it, whichever
  facet set it. Several can be picked; they are ORed like any tree values.
  With more than one selectable overlay on, a click asks which region it
  meant. A region no entry is in does nothing (D50; `pickRegion` in
  `lib/filter.ts`).
- **Box filter:** *Draw a box* lets the reader drag a box over the map
  (Escape cancels), and *Use this view* takes the map's bounds as one, for
  keyboard use. The box is held in the URL as `bbox=west,south,east,north`
  (rounded to four decimals), drawn on the map, and listed at the top of the
  tree and as a chip, each with a way to clear it. Projects meet it by their
  point; a plant meets it through a project inside it that also meets the
  query's project filters, and the map draws only those projects (D51;
  `withBbox`, `matches`).
- **Plant use:** retired with v1.0.0's Halftone mode (D77); the layer
  list no longer offers it ([map.md](map.md#overlays)).
- **What gets planted here:** under the map, once a region filter holds a
  value (a region picked on the map, or a value under a project's
  Location or a plant's Used in), the plants listed on every project in
  the selected regions, whatever the other filters: the number of projects
  (the sample size) and the note that the library reflects the projects
  entered; taxa, names not in the library, native share, and total
  quantity, each with its projects; the mix by form; and the plants ranked
  by projects or by quantity (the first 20, then *Show all*), each linked,
  with its projects and quantity. *Download as CSV* saves the ranked table
  (rank, botanical and common name, form, projects, quantity;
  `regionCsv` in `lib/export.ts`). With one region selected, *Compare with
  another region* opens the [compare page](#compare-page) with it; with
  two, *Compare these two side by side* opens it with both. With no region selected a line says how
  to pick one. The figures are `regionSummary` over `projectsIn`, run in
  the browser on `site/public/analysis.json`, fetched the first time a
  region is selected (`site/src/islands/RegionView.tsx`,
  `lib/analysis-data.ts`; D67).
- Both carry over to the list view in the query string. With no results the
  map stays, so a pick can be undone on it. A map view opened with region
  filters (a detail page's *on the map* link, or a list view's) switches on
  the overlays that hold them, so the regions show picked.
- **Position:** the map opens on the three states, or at `center=lon,lat`
  and `zoom` from the URL; a move the reader makes writes them back
  (`mapPosition`, `withMapPosition`).
- **Without JavaScript** the page lists every entry with a note; **without
  WebGL** the island shows the list view with a note.

`npm run a11y` loads the map view at both widths, fails if the map
drew no project or palette marks, and runs axe with the results panel showing (D49);
it also loads the map view with shrubs in Washington, switches on *Plant
use*, and checks its legend and the per-region view.

### Plant page

Rendered from the plant's detail view (`plantView` in
`lib/detail-view.ts`), as its [detail modal](#detail-modals) is. Botanical
name, form and family (linked to the Atlas filtered by them), common
names, synonyms, summary, conditions, *Add to list*, and the actions bar
(*Filter Atlas to this species*, *Print cut sheet*, *Entry as JSON*, *Add
photo*, *Suggest an edit*, *Add field note*); the image gallery, pinned first, each
with its credit and license; the description; a traits table grouped as
Size and habit, Site, Seasonal interest (with a bloom calendar), Ecology,
and Uses, with every value linked to the Atlas filtered by it, a marker
on any value resting on a staff observation, and field notes shown beside
the trait they address; Used on, when a project lists it by ref (each
project with its place, the quantity listed, and its completion year,
"(proposed)" when proposed, most recent first, then totals of projects and
plants by state, each state linked to the Atlas on this species in that
state (`?species=plant/<id>&geo.state=<code>`), a
note naming the states it is used in outside its native range, totals by
completion year with the projects that have no date, and the number of
projects behind the figures, with the note that they reflect the projects
entered, not the region's planting as a whole; all from
`plantDistribution`; and *Compare with another plant*, which opens the
[compare page](#compare-page) with it);
a small map of those projects, each sized by the quantity listed, as the
map view draws the plant alone; Often planted with, when it is used: its companions,
each linked with the number of projects it shares (or a line saying none
shares two yet); In palettes, the palettes whose lists ref it, by name;
related plants (the same species and its cultivars and varieties); sources, each with its link, the fields it supports, the
access date, and its citation; further reading; and field notes.

Field notes close a plant, project, or palette page alike
(`FieldNotesSection` in `site/src/components/ui/DetailView.tsx`, from
`fieldNoteViews`; `FieldNotes.astro` for a palette page): each with its topic (and trait, on a plant), the
note, the author's name and role, the date, and the state and project it
comes from, the project linked to its page.

### Compare page

`/compare/` sets two plants, or two regions, side by side on the same
measures (`site/src/islands/Compare.tsx`). What is compared is in the query
string, `?plants=plant/a,plant/b` or `?regions=state:WA,county:53033`
(`readComparison`, `comparisonSearch`, and `compareUrl` in
`lib/compare.ts`); a choice the reader makes writes it back. It fetches the
index (for names) and `site/public/analysis.json` (for the figures) and
computes them with the build's own functions (P3). It is reached from a
plant page's Used on and from the map view's per-region view, and isn't in
the top bar.

- **Choosing.** *Two plants* or *Two regions*, then a first and a second
  picker: the plants listed by ref on any project, by name; or the regions
  holding any project, grouped by level as the selectable overlays list
  them (ecoregions, counties, states) and named as their facets name them.
  A plant or region from the URL that no project uses is still offered, so
  a link from a plant page always shows. Until both are chosen a line says
  what to choose.
- **Every figure gives its sample size** ("12 plants on 3 projects"), and a
  line above the tables gives each side's projects, the projects listing
  both plants (or in both regions), and the note that the library reflects
  the projects entered, not the region's planting as a whole.
- **Two plants** (`comparePlants`): projects, total quantity, native range,
  and the states it is used in outside it (*Unknown* without a range); then
  by state, by ecoregion, by county, and by completion year with *No
  completion date*, each row a region or year either plant has, *None*
  where one has none. Each plant's figures are its plant page's
  `plantDistribution`. The column heads link the plant pages.
- **Two regions** (`compareRegions`): projects, taxa, names not in the
  library, native share, and total quantity, each with its projects; the
  mix by form; the first ten plants each ranks by projects; and *Planted in
  both*, the plants listed in both with their figures in each, those on
  more projects on both sides first (or a line saying none is). Each
  region's figures are the per-region view's `regionSummary` for it alone.
  The column heads link the map view filtered to the region.
- Every table has the same three equal columns, so the sides line up down
  the page; on a narrow screen a table scrolls sideways.

`npm run a11y` loads it empty, with two plants used on projects, and with
two states.

### Project page

Rendered from the project's detail view (`projectView` in
`lib/detail-view.ts`), as its [detail modal](#detail-modals) is. Name, place and state ("Portland, OR": the place, else the county, named from
the boundary layers), summary, a facts table (landscape architect, client,
type, size, construction budget, cost per acre, status, completion, place,
county, state, ecoregion; a fact the entry leaves blank, as every fixture
does the client and budget, has no row), the plant schedule, and the list summary. The schedule is one table per
form (botanical name, common name, quantity, and the size, spacing, and note
columns when any line has one); a plant links to its page, and names the
library doesn't hold sit last, under "Not in the library", as plain text. The
summary gives taxa, names not in the library, total quantity, native share
(or "Unknown"), and the quantity mixed by form and by life cycle, with
unsourced lines under unknown. Architect, client, type, status, and the four
location facts link to the Atlas filtered by that value (state and
ecoregion as `geo.state` / `geo.ecoregion`, the rest as `project.*`); the
links are built from the project's own index record, so each names a
value the index offers. Below the facts, a small map shows the project's location. After
the summary comes the compatibility panel, over the list alone, since a
project states no site conditions. *Open in workspace*, under the
actions bar, links the workspace's share URL for a copy of the list, with the
project's location as the site's; the actions bar under the summary has
*Use plant list as reference palette* and the [exports](#exports-and-print) (*Schedule as CSV*, *Print schedule*, *Entry as JSON*), then *Add photo* and *Suggest an edit*. A project card shows name,
place and state, type, status, completion year, size in acres, and plant
count (taxa plus unsourced names, D37).

### Palette page

Name, the place when its site has a location, summary, description, and
site conditions (sun, moisture, and drainage, each value linked to the
Library filtered by it, built from the palette's index record as a project
page's facts are; a stated hardiness zone; the place); a palette with none
says it is checked only for whether its plants suit each other. A small map
shows a located palette's point. The plant list is the project schedule
(`Schedule` in `site/src/components/ui/`), with the quantity column only
when a line has a quantity, with *Open in workspace* above it (the list and
its site) and the same [exports](#exports-and-print) as a project page, and then the compatibility panel with the site's fit. A plant
page has *Add to list* under its conditions, with *Print cut sheet* and
*Entry as JSON*.

### Compatibility panel

`CompatPanel` in `site/src/components/ui/`, rendered at build on project and
palette pages from the entry's derived `compatibility`, and ready for the
workspace. For each axis (sun, moisture, soil drainage, hardiness zone,
water use) it gives a status in words (Shared, Conflict, No data), the
sentences from `describeAxis` in `lib/compat-text.ts`, and a
plant-by-value grid:

- **Words:** what every plant with data shares; or, with nothing shared,
  which plants to remove, what each needs, and what the rest would then
  share, with tied alternatives numbered; the plants with no data; and,
  with a site, the plants not suited to it. A plant suits a site's sun,
  moisture, and drainage when it accepts any one value the site states,
  since they differ across a site, and its zone when it accepts every half
  zone (D69); several values read "full sun or shade".
- **Grid:** one row per plant (linked), one column per value, a dot with
  the text "Yes" where the plant accepts it. Shared columns are tagged
  "shared" and shaded, the site's values tagged "site", a plant a conflict
  names tagged "conflict" and ruled, and a plant with no data reads "No
  data" across the row. A Site column gives Suits, Not suited, or Unknown
  where the site states the axis. Hardiness shows only the half zones from
  the lowest to the highest the plants and the site reach (`gridColumns`).
  An axis no plant has data on shows its sentence and no grid (D55).

### Workspace

`/workspace/` is the `Workspace` island (`site/src/islands/Workspace.tsx`),
a design tool for mocking up a plant list in the browser, with no account.
The list model is `lib/workspace.ts`: a list's lines are palette list items
and its site is a palette's `site`, so the build's `compatibility` takes
them as they are.

- **Lists:** kept in local storage (`plant-library:workspace`), several by
  name: choose one, rename it, start a new one, or delete it. What storage
  holds is cleaned on reading (vocabulary values, valid zones, refs and
  short text only); a list is never dropped for its length. When the
  browser refuses storage, a note says the list lasts only for the visit.
- **Limit:** a list holds at most `listLimit` lines, four per species in
  the library (`listLimit` in `lib/workspace.ts`; 1,880 for the prototype
  plants), room for several sizes of every species (D69). An add that
  would pass it (a plant, a name, *Add to list* with a project's or
  palette's whole list, a CSV import, a share link) is refused whole, with
  a message saying the list's size and the limit; at the limit the
  workspace's Add buttons are off and a note says so.
- **Share link:** `/workspace/?list=…`, the list's name, site, lines, and
  grouping as URL-safe base64 of JSON. Opening one adds a copy as a new
  list, cleaned the same way, unless it is over the limit, and drops the
  parameter from the address.
  Project and palette pages' *Open in workspace* links are such URLs, built
  at build time.
- **Plants:** search within the workspace (the Library's search, plants
  only) with an Add button per hit, and a way to add the search text as a
  name not in the library; *Add to list* on cards and plant pages. Each
  line takes a quantity, size, spacing, and note (saved when a field is
  left), moves up or down, and can be removed. *Group by form* shows the
  lines under their forms (vocabulary order, names not in the library
  last); reordering is off while grouped.
- **Site:** sun, moisture, and soil drainage (several values each), a
  hardiness zone (whole or half), and a location, clicked on a small map
  (which shows the projects for context and the site as a palette point)
  or entered as coordinates. The location gives the state and ecoregion,
  found in the map's own states and ecoregions overlay files, fetched when
  a location is first set; the zone isn't derived (D33).
- **Feedback:** the plants' full entries (`data/plant/<id>.json`) are
  fetched as they join the list. The summary gives taxa, names not in the
  library, total quantity, native share for the site's state, and the mix
  by form and by life cycle (`listSummary`); the bloom calendar counts the
  plants in bloom per month and names the months nothing blooms in; and the
  compatibility panel is `CompatPanel` over `compatibility` of the list and
  the site.
- **Plants that fit:** the plants the compatibility panel would pass
  (`fitFilters`): on each axis the site's values where it states it,
  otherwise the values the list's plants share. Shared values and the
  site's sun, moisture, and drainage values combine as OR, as the
  Library's filters do, since a plant accepting any one of them keeps a
  value shared or has a place on the site. A whole site zone needs both its
  halves, which the Library can't filter, so the workspace applies that
  itself (`fitsEvery`, D69). Up to
  twelve not already on the list are shown, each with an Add button, with
  a link to all of them in the Library; when the workspace applied a
  condition itself, the link opens the Library's filters and says how
  many plants they give there. The companions of the plants already chosen come first, ranked
  by their shared projects summed over the list's plants
  (`companionScores`, `companionsFirst` in `lib/workspace.ts`), and are
  marked "often planted with the list's plants"; the index carries each
  plant's companions for this.

- **Export:** *Schedule as CSV*, *Palette file (JSON)*, *Submit to
  library* (the Submit palette form with the list filled in,
  `/contribute/?form=add&type=palette&list=…`), *Print schedule*, and
  *Print cut sheets* ([Exports and print](#exports-and-print)), with any
  reason the palette file would fail validation listed beside them; and
  *Import*, which opens a CSV plant schedule as a new list.

`npm run a11y` checks the workspace empty and holding a fixture palette's
list opened from its share link.

### Exports and print

`lib/export.ts` holds the export rules, shared by the build, the
workspace, and the tests (D57).

- **CSV plant schedule:** the columns *Botanical name* (without a trade
  name, as a schedule writes it), *Common name*, *Quantity*, *Size*,
  *Spacing*, *Note*, one row per line in list order, RFC 4180 quoting and
  CRLF line ends. A name the library doesn't hold is written as it is,
  with no common name. Text a spreadsheet would run as a formula gets a
  leading apostrophe, which reading takes off. `npm run build:index`
  writes each project's and palette's as `data/<type>/<id>.csv` beside its
  stored entry; the workspace makes its own in the browser.
- **Reading a CSV schedule** (`linesFromCsv`): the header names the
  columns in any order and case, and only *Botanical name* is required. A
  name the library holds (its botanical name, with its trade name, or a
  synonym, compared as validation compares them, `normalizeName`) becomes a
  ref, any other stays text; values are cleaned as a share link's are. The workspace opens the
  result as a new list.
- **JSON:** an entry as stored is `data/<type>/<id>.json`, which every
  detail page offers as *Entry as JSON*. A workspace list downloads as a
  palette entry (`paletteEntry`): its id is the slug of its name, it is
  dated today, text the library holds becomes a ref, an empty site is
  left out, the summary is a placeholder to rewrite, and with
  `fixturesOnly` on it is a fixture. `paletteProblems` names what would
  still fail validation, which the workspace can know: the same plant
  twice at one size, and a location outside the three states.
- **Print view** (`/print/`, the `Print` island): `?list=…` (a share
  link's list) prints its schedule, as a project page shows it, with its
  site conditions and total; `?sheets=1&list=…` prints cut sheets of the
  plants on the list; `?plants=plant/a,…` prints those plants' (a plant
  page's *Print cut sheet*); and `?sheets=1` with the Library's query
  prints the cut sheets of its results' plants, in its order (the
  Library's *Print cut sheets*, which the list view showed when the results
  held a plant; with the list view gone, A6 links it from the Atlas
  results). A cut sheet (`lib/cutsheet.ts`) gives the names, family,
  form, summary, the pinned image (else the first) with its credit and
  license, the traits as text in the plant page's groups, and every
  citation. At most `MAX_SHEETS` (100) are fetched; past that the page
  says how many it left out. On paper the top bar, footer, and actions are
  hidden and each cut sheet starts a page; the print tokens set the type
  sizes.

`npm run a11y` checks the print view of a fixture palette's schedule and
of its cut sheets.

### The fixture library

`tests/fixtures/library/` holds 14 made-up plant entries and generated
images covering the data model's cases (a variety, a cultivar, a hybrid
cultivar with a trade name, synonyms, a wrapping bloom, a non-native, a
staff observation, two citations of one trait), 7 fictional projects
([sources.md](sources.md#fixture-projects)), and 3 fictional palettes
([sources.md](sources.md#fixture-palettes)). The tests use it.
`npm run build:fixtures` and `npm run dev:fixtures` build the site from it
(`PLANT_LIBRARY_DATA`), and every page then carries a banner saying its
values haven't been checked against the sources they cite.

A build of the library's own content shows a banner too when any plant is
a fixture (`meta.fixture: true`), as every prototype plant is
([sources.md](sources.md#data-stages)).

## Where the rules live

`config/types.json` (facets, sorts, search fields), `lib/facets.ts`,
`lib/filter.ts`, `lib/atlas-query.ts`, `lib/atlas-search.ts`, `lib/spatial.ts`, `lib/filter-tree.ts`, `lib/map-data.ts`, `lib/compat-text.ts`, `lib/workspace.ts`, `lib/export.ts`, `lib/cutsheet.ts`, `lib/build-data.ts`, `site/src/islands/Library.tsx`, `site/src/islands/Workspace.tsx`, `site/src/islands/Print.tsx`, `site/src/islands/Contribute.tsx`, `site/src/islands/Compare.tsx`, `lib/compare.ts`,
`site/src/pages/`, and the shared components in
`site/src/components/ui/`, which both the pages and the island render.

## Extending

- **A new facet:** an entry in the type's `facets` in `config/types.json`
  with a kind, a path into the entry (`data.…` or `derived.…`), and a
  vocabulary list, buckets, or a `labels` source. No code.
- **A new sort:** an entry in the type's `sorts`.
- **A new page:** a file in `site/src/pages/` using `layouts/Base.astro`;
  every internal link goes through `url()` from `lib/site.ts`.

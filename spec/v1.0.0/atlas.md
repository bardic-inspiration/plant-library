---
depends: []
---

# Atlas interface and query model

## Goal

Make the map the whole product at `/`: a three-pane desktop workspace (filters
left, map center, simultaneous **Projects** and **Species** panels right) and
a three-screen mobile experience (**Filters**, **Map**, **List**), backed by
one coupled relational query engine so every filter updates projects, species,
and the map in lockstep (P1, P3, P4, P10).

## Design

### Desktop layout

At viewports `>= 64rem`, `/` renders a full-viewport-height application frame
under a compact top bar, with no page-level scroll:

```
┌─────────────────────────────────────────────────────────────────────────┐
│ Plant Atlas                           Atlas · Contribute · About       │
├──────────────────┬───────────────────────────────┬──────────────────────┤
│ FILTERS          │ MAP                           │ PROJECTS (42)  [↕] ▾ │
│ [Search/add...]  │ [Pins | Halftone] [Draw area] │ ┌──────────────────┐ │
│ Active chips     │ [Overlays ▾]                  │ │ Project row      │ │
│                  │                               │ │ Project row      │ │
│ ▸ Spatial        │         MapLibre canvas       │ │ ...              │ │
│ ▸ Reference pal. │                               │ └──────────────────┘ │
│ ▸ Species traits │                               ├──────────────────────┤
│ ▸ Project attrs  │                               │ SPECIES (118)  [↕] ▾ │
│ ▸ Tags           │                               │ ┌──────────────────┐ │
│                  │ [Legend]                      │ │ Species row      │ │
│                  │                               │ │ Species row      │ │
│                  │                               │ │ ...              │ │
└──────────────────┴───────────────────────────────┴──────────────────────┘
```

- **Left rail (Filters):** ~`19rem` wide (`--atlas-filters-width`), vertically
  scrollable, separated by a 1px black rule. Holds the search/autocomplete bar,
  removable active filter chips (with *Clear all*), and the structured filter
  tree. Can be collapsed to a slim toggle tab on mid-sized desktops (`64rem`–
  `80rem`) so the map keeps breathing room.
- **Center stage (Map):** flexible (`1fr`, min `26rem`), full height. Floating
  crisp square-cornered toolbars (white fill, 1px black border, no shadow)
  hold the Pins/Halftone display switch, Drawn area tool, and Overlays menu;
  the bottom corner holds the active legend.
- **Right rail (Two simultaneous results panels):** ~`24rem` wide
  (`--atlas-results-width`), split vertically into **Projects** (top) and
  **Species** (bottom), each with its own sticky header (label, live count,
  sort selector, and an expand/reset height toggle: `50 / 50` default,
  `Projects expanded`, or `Species expanded`) and independent vertical scroll.
  Both panels remain visible together at all times—there is no mode switch
  hiding one to inspect the other.
- **Opening state:** the entire portfolio is plotted on the map framed to
  Washington, Oregon, and California, with no filters active. The Projects
  panel lists all projects; the Species panel lists all species used on at
  least one project, sorted by project count (most used first) so the user
  immediately sees the firm's planting staples.

### Mobile layout

Below `64rem` (phone and narrow tablet), drawers over the map are replaced by
**three separate full-height screens** switched by a persistent bottom bar
(touch targets `>= 2.75rem`, `--p-hit`):

| Tab | Badge | Shows |
|---|---|---|
| **Filters** | Active filter count (when `> 0`) | Search/autocomplete, active chips, full filter tree, and a sticky bottom bar showing live counts (`42 projects · 118 species`) with a button to jump to **Map** or **List**. |
| **Map** | — | Full-screen MapLibre canvas with compact top toolbar (Pins/Halftone, Drawn area, Overlays) and collapsible legend pill. |
| **List** | Total projects / species | Sticky segmented switcher at top of the screen: **Projects (42)** \| **Species (118)**, with sort control and full-height scrollable rows. |

Switching tabs never resets filters, scroll position within the other tab, or
map camera position.

### Coupled query model

`lib/atlas-query.ts` holds one pure function, `queryAtlas(index, query)`,
shared by the island, the map, and the tests (P3). Unlike v1's Library—where a
`type` filter selected either plants or projects—Plant Atlas **always
evaluates both Projects and Species simultaneously** from the same query:

1. **Spatial filters** (`geo.state`, `geo.ecoregion`, `area`): narrow projects
   by `location` ([spatial-filters.md](spatial-filters.md)).
2. **Project filters** (`project.*`, reference palette filter, project tags):
   narrow projects by their own facets and palette match threshold
   ([palettes.md](palettes.md)).
3. **Plant filters** (`plant.*`, explicit `species` selection, plant tags):
   narrow species by their traits or explicit selection.

Let `P_base` be projects passing (1) and (2), and `S_base` be species passing
(3).

- **When no plant filters or explicit species are active:**
  - `Projects = P_base`.
  - `Species` = all species referenced on at least one project in `P_base`,
    each carrying `projects` (count of projects in `P_base` listing it) and
    `quantity` (sum of its quantities across `P_base`).
- **When plant filters or explicit species ARE active:**
  - If explicit `species` has multiple items and `match=all` is chosen, a
    project in `P_base` passes only if its plant list refs **every** selected
    species; otherwise (`match=any`, default for trait filters and single
    species), a project in `P_base` passes if its plant list refs **at least
    one** species in `S_base`.
  - `Projects` = the passing subset of `P_base`. Each project row also records
    `matchedSpecies` (count of species in `S_base` it lists) and
    `matchedQuantity` (sum of their quantities on that project).
  - `Species` = species in `S_base` referenced on at least one project in
    `Projects`, with `projects` and `quantity` computed **strictly over
    `Projects`**.
  - Species in `S_base` that appear on **0** matching projects are excluded
    from the main ranked list (because every Atlas result has project
    locations) and summarized in a quiet footer disclosure at the bottom of
    the Species panel: *"N matching species not used on any matching project"*
    (expandable to inspect or open their Plant modal).
- **Facet semantics:** values within one facet combine as **OR**; distinct
  facets combine as **AND**; an entry missing a trait value never matches a
  filter on that trait (P2, D6). Unsourced plain-text plant names never satisfy
  species filters or counts (D36, D65).
- **Dynamic facet counts:** every filter value shows the count of projects (for
  project/spatial facets) or used species (for plant facets) that checking it
  would produce given all other active filters.

### Search and filter-building

The top of the Filters rail holds one **search and filter-picker input**
powered by MiniSearch (client-side, no network call):

- **Structured suggestions (primary path for Flagship Task 1):** as the user
  types, a crisp dropdown groups top matches by kind:
  - **Species** (matches botanical name, common names, synonyms, trade name) →
    selecting adds a `species=<key>` chip.
  - **Projects** (matches project name, landscape architect, client, place) →
    selecting either opens the Project modal or adds a project filter chip.
  - **Regions** (matches State and Ecoregion names) → selecting toggles that
    spatial filter chip (`geo.state` or `geo.ecoregion`).
  - **Traits & Types** (matches vocabulary labels such as *Graminoid /
    Grasses*, *Streetscape*, *Shade*) → selecting checks that facet value.
  - **Standard palettes** (matches saved palette names) → selecting loads it
    as the active reference palette.
- **Free-text fallback:** pressing Enter without selecting a suggestion
  applies `q=<text>`. If `q` matches species, it narrows `S_base` (and
  therefore Projects containing them); if `q` matches projects, it narrows
  `P_base` (and therefore Species planted on them); if `q` matches both, the
  result is the union of both paths with a clear chip `Search: "<text>"`.
- **Filter tree:** preserves the disclosure-button tree model (D70) grouped
  into four clear top-level sections—**Spatial** (States, Ecoregions, Drawn
  area), **Reference palette**, **Species** (form, life cycle, size, sun,
  moisture, soil, hardiness, water use, tolerates, bloom, native, taxonomy),
  and **Projects** (type, status, completed, size, budget, cost per acre,
  landscape architect, client), followed by **Tags**. The v1 top-level `Type`
  checkboxes and redundant `Used in` / `Uses plant` cross-filter groups are
  removed because the coupled model handles cross-filtering natively.

### Result rows and map coordination

Rows are compact, tabular, scannable, and carry factual data only (UX Goal 3).
Clicking a row opens its detail modal ([details.md](details.md)).

- **Project row (default fields):**
  - Project name (strong) + Type accent bar/dot + type label (e.g. `Park`,
    `Streetscape`; hollow indicator if `proposed`).
  - Location (`Portland, OR`, from `derived.placeName`), Client (omitted when
    blank), Size (`4.2 ac`).
  - Contextual figure when relevant: when plant filters are active, shows
    matching count (`3 matched · 180 plants`); when a reference palette filter
    is active, shows palette match % ([palettes.md](palettes.md)).
  - **Default sort:** Name A–Z (switching automatically to *Palette match*
    when a palette filter is set, or *Matching quantity* as an available sort
    when plant filters are active). Other sorts: Size, Completed year,
    Plant taxa count.
- **Species row (default fields):**
  - Primary common name (when present) + styled botanical name (italic
    epithets, upright rank/cultivar per `lib/names.ts`).
  - Form badge with `--accent` swatch (e.g. `Tree`, `Graminoid`).
  - Scoped usage figures: **`N projects`** and **`M plants`** (total quantity
    across the active Projects panel).
  - **Default sort:** Most projects (ties broken by total quantity, then
    botanical name). Other sorts: Total quantity, Botanical name, Common name,
    Height.
- **Bidirectional hover/highlight:** hovering a Project row emphasizes its pin
  (or highlights its halftone cell) on the map; hovering a Species row
  temporarily highlights the projects containing it on the map. Clicking a
  Project pin opens a concise map popover with an *Open details* trigger for
  the Project modal.
- **Scale handling:** both panels render efficiently at 500+ projects and 500+
  species (windowed/chunked rendering or progressive slice with *Show all*,
  without dropping keyboard search or accessibility).

### URL state

Every Atlas state is serialized canonically in the query string
(`lib/filter.ts`), making any view bookmarkable and shareable (UX Goal 6):

| Parameter | Purpose | Example |
|---|---|---|
| `q` | Free-text search | `q=willow` |
| `species` | Explicit selected species (repeated) | `species=plant/acer-circinatum` |
| `match` | Multi-species match mode (`any` default omitted, or `all`) | `match=all` |
| `plant.<facet>` | Plant trait facets (repeated) | `plant.form=graminoid&plant.height=3-6` |
| `project.<facet>` | Project attribute facets (repeated) | `project.projectType=streetscape` |
| `tag.<key>` | Tag filters (repeated) | `tag.program=green-streets` |
| `geo.state` | Selected state codes (repeated) | `geo.state=WA` |
| `geo.ecoregion` | Selected EPA Level III codes (repeated) | `geo.ecoregion=2` |
| `area` | Drawn polygon vertices ([spatial-filters.md](spatial-filters.md)) | `area=-122.5,47.4;-122.1,47.4;-122.1,47.8;-122.5,47.8` |
| `palette`, `paletteMin`, `paletteMode` | Reference palette filter ([palettes.md](palettes.md)) | `palette=palette/rain-garden&paletteMin=75` |
| `map`, `encode`, `color` | Map display mode & halftone options ([map-graphics.md](map-graphics.md)) | `map=halftone&encode=quantity&color=form` |
| `overlays` | Active reference boundary overlays | `overlays=ecoregions,states` |
| `center`, `zoom` | Map camera position (view only; never filters) | `center=-122.33,47.61&zoom=7.5` |
| `sortProjects`, `sortSpecies` | Per-panel sort when non-default | `sortSpecies=quantity` |
| `detail` | Open detail modal entry key ([details.md](details.md)) | `detail=project/bothell-main-st` |

Checking a filter pushes a browser history entry; typing search or panning the
map replaces the current history entry.

### No-JS and no-WebGL fallbacks

- **Without JavaScript:** `/` renders a clean static list of projects and
  species linking to their standalone detail pages (`/project/<id>/`,
  `/plant/<id>/`), with a concise note that the interactive map and filters
  require JavaScript.
- **Without WebGL:** the Filters rail and both simultaneous results panels
  work identically in memory; the center map pane displays a clear note that
  WebGL is unavailable (Spatial filters remain usable via the State and
  Ecoregion checkboxes in the Filters rail).

## Cases

All seven example queries from issue #86:

1. **`{selected species}`** (e.g. *Acer circinatum*): user types `"vine maple"`
   in search and selects *Acer circinatum* (`species=plant/acer-circinatum`).
   Projects panel shows every project listing it; Species panel shows *Acer
   circinatum* with its project count and total quantity; map plots those
   projects (and optional native range tint).
2. **`Plants of {type: grasses, height: 3-6'} in {state: Washington}`**
   (Flagship Task 2): `plant.form=graminoid&plant.height=3-6&geo.state=WA`.
   Projects panel shows WA projects planting at least one 3–6 ft graminoid;
   Species panel shows those graminoids with WA-scoped project counts and
   quantities; map plots only those WA projects.
3. **`Projects containing {species}`** (Flagship Task 1): same as Case 1;
   completes from cold load in 2 interactions (type → pick suggestion).
4. **`Projects containing at least 75% of {palette}`**:
   `palette=palette/<id>&paletteMin=75` (or `palette=project/<id>`). Projects
   panel shows projects meeting `>= 75%`, sorted by match %, each showing its
   percentage; Species panel shows species planted across those matching
   projects.
5. **`Projects in {ecoregions} containing {plant, plant, plant}`**:
   `geo.ecoregion=2&geo.ecoregion=3&species=plant/a&species=plant/b&species=plant/c&match=all`.
   Projects panel shows only projects in either ecoregion whose plant list
   contains all three species; Species panel scopes counts to those projects.
6. **`Plants used in {projects of client: King County Parks & Recreation}`**:
   `project.client=King+County+Parks+%26+Recreation`. Projects panel shows
   that client's projects; Species panel lists every plant used on them,
   ranked by how many of that client's projects used it.
7. **`Plants of type {grasses} in {dry climates} for {clients of type: public
   university}`**: in v1.0.0, `plant.form=graminoid` pairs with dry
   ecoregions (e.g. Columbia Plateau, Blue Mountains) and `projectType=campus`
   (or a client-type filter if Open Question 2 adds `clientType`); dedicated
   Climate class spatial filtering arrives post-v1.0.0
   ([spatial-filters.md](spatial-filters.md#spatial-filter-taxonomy)).
8. **Zero results:** when filters leave 0 matching projects, the map stays
   visible (never hidden, so spatial picks can be undone directly on it), the
   Projects panel shows a clear empty state with *Clear filters*, and the
   Species panel shows the muted unused-species count if plant filters matched
   catalog species not on any matching project.

## Done when

- `lib/atlas-query.ts` has unit tests covering all 8 cases above, coupled
  project/species counts, `match=any` vs. `match=all`, zero-result handling,
  and URL round-trip serialization.
- Playwright E2E walkthroughs verify Flagship Tasks 1 and 2 in ≤ 3
  interactions from a cold load on both `1280×800` and `360×740`.
- Automated test confirms panning/zooming never changes either results panel.
- `npm run a11y` passes at `1280×800` and `360×740` on the Atlas shell,
  filters, both panels, and mobile three-screen navigation.

## Open questions

- **Client type field (`clientType`):** Issue #86's seventh example query
  references *"clients of type: public university"*. Currently
  `schemas/project.schema.json` has `projectType` (which includes `campus` and
  `civic`) and free-text `client`, but no `clientType` vocabulary. Decide
  whether v1.0.0 adds an optional `clientType` vocabulary field (e.g.
  `public-agency`, `university`, `municipal`, `private`, `nonprofit`) to
  projects (and fixture projects), or defers it and uses `projectType` / tags
  in v1.0.0.
- **Unused catalog species visibility:** confirm whether species matching
  plant filters with 0 matching projects should sit behind the collapsed
  disclosure at the bottom of the Species panel (proposed above), or appear
  inline with `0 projects` whenever the user explicitly searches by name.

## Out of scope

- Configurable result-row columns (earmarked for v1.1).
- Natural-language / LLM query bar (requires an API key, deferred).
- Multi-selection comparison sets on one map (earmarked for v1.1).
- Accounts, saved server-side queries, or in-browser editing of entries (P1).

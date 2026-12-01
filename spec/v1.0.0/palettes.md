---
depends: []
---

# Palettes as comparison references

## Goal

Reposition palettes from a top-level browsing type to a **comparison
reference** inside Plant Atlas: let landscape architects compare projects
against a maintained standard (such as an agency's approved plant list) or an
ad hoc plant list (such as another project's schedule), and filter projects by
a percentage match threshold (P1, P3, P4).

## Design

### Role in the Atlas

In v1, `palette` sat beside `plant` and `project` as a third browsable type
with its own map points, filter-tree branch, and `/workspace/` page. In Plant
Atlas v1.0.0:

- Palettes are **removed** from top-level Atlas browsing results (the right
  rail shows only **Projects** and **Species**).
- Palettes are **removed** from the map's point layers (no `palette-points`
  layer on the Atlas map).
- `/workspace/` is **removed altogether**
  ([migration.md](migration.md#route-and-url-migration)). Saved standard
  palettes (`content/palette/*.json`) remain first-class files in the repo,
  contributed through `/contribute/` or PRs (P1), with standalone
  `/palette/<id>/` pages kept intact.
- Inside the Atlas, palettes live in the **Reference palette** control in the
  Filters rail (and as contextual actions inside Project modals), acting as a
  filter and comparison lens over projects.

### Reference palette sources

A user can load a reference palette into the Atlas filter from two sources:

1. **Saved standard palette** (`palette=palette/<id>`): chosen from a dropdown
   or search autocomplete listing all `content/palette/*.json` entries (with
   species count shown, e.g. *"PNW Rain Garden Standard · 14 species"*).
2. **Ad hoc palette:** built on the fly without saving an entry:
   - **From any project** (`palette=project/<id>`): *"Use this project's plant
     list as reference palette"* inside a Project detail modal or row menu.
   - **From a custom species set or CSV** (`palette=custom` using the active
     `species` selection, or importing a CSV schedule right inside the
     Reference palette panel—reusing `linesFromCsv` from `lib/export.ts`, P3).

### Percent-of-palette matching

`lib/palette-match.ts` computes match percentages as pure functions over the
index, supporting **two plain-language modes** so both design-firm
kit-of-parts comparisons and public-agency / university approved-list
compliance checks work cleanly without statistical jargon:

Let `S_R` be the set of distinct library species refs in the reference palette
`R`, and `S_P` be the set of distinct library species refs on candidate
project `P` (with quantities `q_P(s)`).

| Mode | UI wording | URL `paletteMode` | Formula |
|---|---|---|---|
| **Coverage** *(default)* | `Contains ≥ [75%] of {palette}` | `contains` *(default, omitted)* | `|S_P ∩ S_R| / |S_R| × 100%` |
| **Compliance (by species)** | `≥ [75%] of project is from {palette}` | `from` | `|S_P ∩ S_R| / |S_P| × 100%` |
| **Compliance (by quantity)** | `≥ [75%] of project plants (qty) are from {palette}` | `from-qty` | `sum(q_P(s) for s in S_P ∩ S_R) / sum(q_P(s) for s in S_P) × 100%` |

- **Considered and not chosen:** Jaccard overlap (`|S_P ∩ S_R| / |S_P ∪ S_R|`)
  is counter-intuitive against a percentage threshold (a park containing 9 of
  10 palette species plus 10 others scores 45% rather than 90%).

#### Include cultivars toggle

- **`Include cultivars & varieties`** checkbox inside the Reference palette
  control (`paletteCultivars=1`, off by default):
  - **Off (default):** exact `plant/<id>` ref matching.
  - **On (`paletteCultivars=1`):** normalizes cultivars and infraspecific
    varieties to their parent `genus + species` when checking membership
    (e.g., *Acer circinatum* `'Pacific Fire'` on a project matches *Acer
    circinatum* in a standard palette, and vice versa). Hybrids without a
    species epithet continue matching by exact ref.

#### Edge-case rules

- **Deduplication by size:** a species listed at multiple container sizes
  (`#1`, `#5`) counts **once** in `S_P` and `S_R`; in `from-qty` mode, its
  quantities sum across sizes (consistent with D36, D65).
- **Unsourced plain-text names:** plain-text entries in `plantList` that do
  not resolve to a library `plant/<id>` ref are excluded from both `S_P` and
  `S_R` (never silently treated as non-matching species), and the comparison
  note states how many unsourced names were skipped (consistent with D36).
- **Empty palette:** a reference palette with 0 resolved species refs produces
  no matches and displays a clear note rather than dividing by zero.

### UI and map display

1. **Filter control (in the Filters rail):**
   A compact sentence-style block under *Reference palette*:
   ```
   Reference palette: [PNW Rain Garden Standard (14) ▾]
   Match:             [Contains at least ▾] [ 75 ] %
                      (25%) (50%) (75%) (100%)
   [ ] Include cultivars & varieties
   ```
   - Preset stop chips (`25%`, `50%`, `75%`, `100%`) allow 1-click threshold
     changes alongside a numeric input (`1–100%`).
   - Selecting a reference palette creates a removable chip at the top of the
     Filters rail: `Palette: PNW Rain Garden ≥ 75%` (or `≥ 75% from PNW Rain
     Garden` in `from` / `from-qty` mode).
2. **Project result rows:**
   - Each matching Project row gains a crisp inline figure and hairline bar:
     **`86%`** (`12/14 palette species`) in `contains` mode, **`92%`** (`11/12
     project species`) in `from` mode, or **`95%`** (`950/1,000 plants`) in
     `from-qty` mode.
   - Projects sort by **Palette match (high → low)** automatically when a
     palette filter is applied (ties broken by shared species count, then
     name).
   - **Ad hoc reference project anchor:** when the reference palette comes
     from a project (`palette=project/<id>`), that project stays pinned at
     the top of the Projects panel tagged `Reference` (never hidden, never
     inflating the match count—header reads *"Reference + N matching
     projects"*).
3. **Species result panel (while a palette filter is active):**
   - Continues showing every species planted across the matching projects,
     with a crisp text badge (`In palette`) on species belonging to `S_R` so
     the user can spot both core palette species and common non-palette
     companions used alongside them.
4. **Project detail modal (while a palette filter is active):** the
   [Project modal](../../docs/site.md#detail-modals) gains a palette
   comparison, built here (moved from `details.md` when A4 built the rest
   of the modals, #109):
   - A compact comparison bar sits directly above the plant schedule showing
     the project's match percentage and exact fraction
     ([percent-of-palette matching](#percent-of-palette-matching)).
   - **Missing from project:** a collapsible list of reference palette
     species absent from this project (clickable to inspect each plant in
     place, `data-detail`).
   - **Schedule highlights:** rows whose species belong to the reference
     palette carry a crisp `In palette` badge (text label, never color
     alone).
5. **Map display:**
   - Only projects meeting the threshold appear on the map (in Pins or
     Halftone mode).
   - In Pins mode, clicking a pin displays its exact palette match % in the
     popover. When the reference palette is a project (`palette=project/<id>`),
     that reference project's pin stays visible on the map with a distinct
     selection ring (`--map-selection`) as a geographic anchor.

## Cases

- Saved standard palette (`PNW Rain Garden Standard`, 12 species) with
  threshold `75%` in *Contains* mode: returns projects containing ≥ 9 of those
  12 species, sorted highest match first, each row showing its exact `%` and
  `n/12` fraction.
- Ad hoc palette from a project (`Use "Bothell Main Street" plant list`) at
  `50%`: sets `palette=project/bothell-main-street&paletteMin=50`, pins
  Bothell Main Street at the top of the Projects panel tagged `Reference`
  (outlined on the map), and lists comparable projects beneath it as
  *"Reference + N matching projects"*.
- Agency approved list (80 species) in *From palette* mode (`paletteMode=from`
  or `from-qty`) at `75%`: returns projects where ≥ 75% of the project's
  specified species (or plant quantity) belong to the approved list.
- Toggling `Include cultivars & varieties` on (`paletteCultivars=1`): a
  project planting *Acer circinatum* `'Pacific Fire'` now matches a reference
  palette listing *Acer circinatum*.
- Combining a palette filter with a spatial filter (`geo.state=OR` +
  `palette=palette/rain-garden&paletteMin=75`): returns only Oregon projects
  meeting the threshold and scopes the Species panel to them.
- Project listing *Acer circinatum* in two sizes (`#2` and `#5`): counted once
  toward species presence and summed in `from-qty` mode.

## Done when

- `lib/palette-match.ts` has pure unit tests for `contains`, `from`, and
  `from-qty` modes, `Include cultivars` roll-up, ad hoc reference project
  anchoring (pinned and excluded from match count), threshold filtering,
  tie-breaking sort, size deduplication, unsourced name handling, empty
  palette handling, and URL round-trips.
- Palettes are removed from top-level Atlas results and map points; saved
  standards and ad hoc project/CSV palettes load cleanly in the Reference
  palette control.
- Playwright E2E and `npm run a11y` pass with an active reference palette
  filter (both saved standard and ad hoc project, with cultivar toggle) at
  `1280×800` and `360×740`.

## Open questions

None.

## Out of scope

- Interactive palette drafting workspace (`/workspace/` is removed in v1.0.0;
  [migration.md](migration.md#route-and-url-migration)).
- Weighted importance per species within a palette (e.g. "required" vs.
  "optional" palette species).
- Saving user-created ad hoc palettes to a server (P1; users share them via
  URL or submit a saved standard via `/contribute/`).
- Automated "recommend a replacement species" suggestions (violates UX Goal 3,
  *show data, don't interpret it*).

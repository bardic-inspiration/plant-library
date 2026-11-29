---
depends: [atlas]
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
with its own map points and filter-tree branch. In Plant Atlas v1.0.0:

- Palettes are **removed** from top-level Atlas browsing results (the right
  rail shows only **Projects** and **Species**).
- Palettes are **removed** from the map's point layers (no `palette-points`
  layer on the Atlas map).
- Palettes live inside the **Reference palette** control in the Filters rail
  (and as contextual actions inside Project modals), acting as a filter and
  comparison lens over projects.
- Saved palette entries (`content/palette/*.json`) remain first-class files in
  the repo—reviewed by PR like any other entry (P1)—representing reusable
  **standards** (firm templates, municipal rain-garden lists, university
  approved lists). Their standalone `/palette/<id>/` pages remain intact.

### Reference palette sources

A user can load a reference palette into the Atlas filter from two sources:

1. **Saved standard palette** (`palette=palette/<id>`): chosen from a dropdown
   or search autocomplete listing all `content/palette/*.json` entries (with
   species count shown, e.g. *"PNW Rain Garden Standard · 14 species"*).
2. **Ad hoc palette:** built on the fly without saving an entry:
   - **From any project** (`palette=project/<id>`): *"Use this project's plant
     list as reference palette"* inside a Project detail modal or row menu
     (excludes the source project itself or marks it `100% · Reference` at the
     top of the list so the user can scan the nearest matches right beneath
     it).
   - **From a custom species set** (`palette=custom` using the active
     `species` list, or a quick *"Save selection as ad hoc palette"* / CSV
     schedule upload in the Reference palette panel—reusing `linesFromCsv`
     from `lib/export.ts`, P3).

### Percent-of-palette matching — design proposals

Issue #86 leaves open **how percent-of-palette matching is computed and
displayed**. Because Plant Atlas serves both national design firms (comparing
projects against a 10–30 species design palette or another project) and public
agencies / universities (checking whether projects followed a 50–200 species
approved plant list), four candidate models are proposed below for selection
before A5 is built.

Let `S_R` be the set of distinct library species refs in the reference palette
`R`, and `S_P` be the set of distinct library species refs on candidate
project `P` (with quantities `q_P(s)`).

#### Proposal A — Palette Coverage (Recall / Species Presence)

```
Coverage(P, R) = |S_P ∩ S_R| / |S_R| × 100%
```

- **Plain-English reading:** *"What % of the palette's species appear on this
  project?"*
- **Example:** Reference palette `R` has 8 species. Project `P` plants 6 of
  them plus 18 other species → **75%** (`6 / 8 species`).
- **Pros:** Matches the exact wording of *"Projects containing at least 75% of
  {palette}"*. Works identically when `R` has no quantities (saved standards).
  Finds large parks that incorporate a smaller standard kit-of-parts in one
  zone.
- **Cons:** Does not directly serve an agency with a 120-species Approved
  Plant List (no single project plants 75% of 120 approved species; the agency
  actually wants to know what % of the *project* came from the approved list).
  Also, a very large project with 150 species can easily clear a small palette
  by coincidence unless total taxa is shown beside the figure.

#### Proposal B — Project Fidelity (Compliance / Share of Project)

Two sub-variants:
- **By species:** `Fidelity_taxa(P, R) = |S_P ∩ S_R| / |S_P| × 100%`
- **By quantity:** `Fidelity_qty(P, R) = sum(q_P(s) for s in S_P ∩ S_R) / sum(q_P(s) for s in S_P) × 100%`

- **Plain-English reading:** *"What % of this project's plants come from
  {palette}?"*
- **Example:** University Approved List has 90 species. Project `P` plants 12
  species totaling 1,000 plants; 10 of those species (920 plants) are on the
  approved list → **83% by species** (`10 / 12`) or **92% by quantity**.
- **Pros:** Directly answers public-agency / university standard-compliance
  questions from issue #86. Quantity weighting catches the real-world case
  where a project adds 1 specimen tree off-list while 98% of the planting by
  volume follows the standard.
- **Cons:** Fails the opposite query (*"Projects containing at least 75% of
  {palette}"*): a project with just 2 species, both from a 12-species palette,
  would score 100% fidelity even though it uses only 2 of the 12 palette
  species.

#### Proposal C — Symmetric Overlap (Jaccard Similarity)

```
Overlap(P, R) = |S_P ∩ S_R| / |S_P ∪ S_R| × 100%
```

- **Plain-English reading:** *"How similar is this project's overall species
  list to {palette}?"*
- **Example:** Project X has 20 species; Project Y shares 15 and adds 5
  others → `15 / 25 = 60%`.
- **Pros:** Symmetric and resists giant projects gaming small palettes; great
  for *"find projects most like Project X"*.
- **Cons:** Counter-intuitive against a percentage threshold like *"at least
  75% of {palette}"*: a project containing 9 of 10 palette species plus 10
  other species scores only `9 / 20 = 45%`, surprising users who expected 90%.

#### Proposal D — Dual Plain-Language Modes *(Recommended)*

Expose **Coverage** (Proposal A) and **Compliance** (Proposal B) as a simple
two-option plain-English sentence inside the Reference palette filter, with
**Coverage** as the default:

1. **`Contains ≥ [75%] of {palette}`** (`paletteMode=contains`, default) —
   computes Proposal A: `|S_P ∩ S_R| / |S_R|`.
2. **`≥ [75%] of project is from {palette}`** (`paletteMode=from`) — computes
   Proposal B by species (`|S_P ∩ S_R| / |S_P|`), with an optional switch to
   weight by plant quantity (`paletteMode=from-qty`).

- **Why recommended:** Both formulas are tiny pure functions in
  `lib/palette-match.ts` over the exact same index data, neither exposes
  statistical jargon in the UI, and together they cover *both* primary user
  workflows in issue #86 (design firm kit-of-parts / project-to-project
  comparison AND public agency / university approved-list compliance).

### Edge-case rules (shared across all proposals)

- **Deduplication by size:** a species listed at multiple container sizes
  (`#1`, `#5`) counts **once** in `S_P` and `S_R`; for quantity-weighted
  calculations, its quantities sum across sizes (consistent with D36, D65).
- **Unsourced plain-text names:** plain-text entries in `plantList` that do
  not resolve to a library `plant/<id>` ref are excluded from both `S_P` and
  `S_R` (never silently treated as non-matching species), and the comparison
  note states how many unsourced names were skipped (consistent with D36).
- **Empty palette:** a reference palette with 0 resolved species refs produces
  no matches and displays a clear note rather than dividing by zero.
- **Taxonomic level (open question below):** default proposal is exact
  `plant/<id>` ref matching; rolling cultivars/varieties up to their parent
  species is flagged as an open question.

### Proposed UI and map display

1. **Filter control (in the Filters rail):**
   A compact sentence-style block under *Reference palette*:
   ```
   Reference palette: [PNW Rain Garden Standard (14) ▾]
   Match:             [Contains at least ▾] [ 75 ] %
                      (25%) (50%) (75%) (100%)
   ```
   - Preset stop chips (`25%`, `50%`, `75%`, `100%`) allow 1-click threshold
     changes alongside a numeric input / range slider (`1–100%`).
   - Selecting a reference palette creates a removable chip at the top of the
     Filters rail: `Palette: PNW Rain Garden ≥ 75%`.
2. **Project result rows:**
   - Each matching Project row gains a crisp inline figure and hairline bar:
     **`86%`** (`12/14 species`) — or in `from` mode, **`92%`** (`11/12
     project species`).
   - Projects sort by **Palette match (high → low)** automatically when a
     palette filter is applied (ties broken by shared species count, then
     name).
   - If the reference palette came from a project (`palette=project/<id>`),
     that project is pinned or tagged `Reference` so the user can distinguish
     it from comparable projects.
3. **Species result panel (while a palette filter is active):**
   - Continues showing every species planted across the matching projects,
     with a subtle tag (`In palette`) on species belonging to `S_R` so the
     user can immediately spot both core palette species and common
     non-palette companions used alongside them!
4. **Project detail modal (while a palette filter is active):**
   - Adds a compact **Palette comparison** summary above the schedule showing:
     - Match percentage and fraction (`12 of 14 palette species present`).
     - **Missing from this project:** compact list of the 2 palette species
       not on the project, each clickable to open its Plant modal.
     - Inline `In palette` indicator on shared rows in the plant schedule
       ([details.md](details.md#palette-comparison-in-project-modals)).
5. **Map display:**
   - Only projects meeting the threshold appear on the map (in Pins or
     Halftone mode).
   - In Pins mode, clicking a pin displays its exact palette match % in the
     popover; if the reference palette is a project, its pin carries a
     distinct outline ring (`--map-selection`) so the user sees where the
     reference project sits geographically relative to its closest matches.

### Role of `/workspace/`

The v1 Palette Workspace (`/workspace/`, [docs/site.md](../../docs/site.md#workspace))
remains in the site as a secondary authoring and growing-condition
compatibility tool—reached from *Open in workspace* inside a Project or
Palette modal, or *Create / edit palette* in the Reference palette panel—rather
than competing with the map as a primary browsing surface.

## Cases

- Saved standard palette (`PNW Rain Garden Standard`, 12 species) with
  threshold `75%` in *Contains* mode: returns projects containing ≥ 9 of those
  12 species, sorted highest match first, each row showing its exact `%` and
  `n/12` fraction.
- Ad hoc palette from a project (`Use "Bothell Main Street" plant list`) at
  `50%`: sets `palette=project/bothell-main-street&paletteMin=50`, shows
  comparable projects across WA/OR/CA, and marks Bothell Main Street as the
  reference project on the map and in the list.
- Agency approved list (80 species) in *From palette* mode (Proposal D) at
  `75%`: returns projects where ≥ 75% of the project's specified species (or
  quantities) belong to the approved list, highlighting off-list species in
  each project's detail modal.
- Combining a palette filter with a spatial filter (`geo.state=OR` +
  `palette=palette/rain-garden&paletteMin=75`): returns only Oregon projects
  meeting the threshold, and updates the Species panel to species planted on
  those Oregon projects.
- Project listing *Acer circinatum* in two sizes (`#2` and `#5`): counted once
  toward species presence in the palette match.

## Done when

- Open questions below are resolved and recorded in
  [`docs/decisions.md`](../../docs/decisions.md).
- `lib/palette-match.ts` has pure unit tests for the chosen matching formula(s),
  threshold filtering, tie-breaking sort, size deduplication, unsourced name
  handling, empty palette handling, and URL round-trips.
- Palettes are removed from top-level Atlas results and map points; saved
  standards and ad hoc project palettes both load cleanly in the Reference
  palette control.
- Playwright E2E and `npm run a11y` pass with an active reference palette
  filter (both saved standard and ad hoc project) at `1280×800` and `360×740`.

## Open questions

- **Matching formula choice:** pick one of Proposals A (Palette Coverage), B
  (Project Fidelity), C (Jaccard Overlap), or **D (Dual plain-language modes:
  *Contains ≥ X% of palette* + *≥ X% of project from palette*, recommended)**.
- **Cultivar and variety matching:** if a reference palette names the species
  *Acer circinatum* and a project plants *Acer circinatum* `'Pacific Fire'`,
  should that count as a match (optional genus+species roll-up) or require an
  exact `plant/<id>` ref match (simpler and exact, recommended default for
  v1.0.0)?
- **Reference project in results:** when using Project X as an ad hoc
  reference palette, should Project X stay pinned at the top of the Projects
  panel (marked `Reference`) or be excluded from the list so only *other*
  projects appear?

## Out of scope

- Weighted importance per species within a palette (e.g. "required" vs.
  "optional" palette species).
- Saving user-created ad hoc palettes to a server (P1; users share them via
  URL or submit a saved standard via `/contribute/`).
- Automated "recommend a replacement species" suggestions (violates UX Goal 3,
  *show data, don't interpret it*).

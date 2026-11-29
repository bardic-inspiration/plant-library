# v1.0.0 stage spec — Plant Atlas

The design for **Plant Atlas v1.0.0** (from issue #86). It renames the project
from Plant Library to **Plant Atlas**, removes the standalone list-only
library page, and makes the map the whole product: filters on the left, map in
the center, and two simultaneous results panels (**Projects** and **Species**)
on the right.

This folder follows the repo's stage-spec convention
([`spec/v1/README.md`](../v1/README.md)): it holds only unbuilt design, and
each PR that builds a part deletes it here, describes what now exists in
[`docs/`](../../docs/README.md), and records decisions in
[`docs/decisions.md`](../../docs/decisions.md). Parts with an open question
are not built until that question is answered.

## What Plant Atlas is

A static, map-first analysis and reference tool for landscape architects who
want to understand **what was planted where**, across many projects:

- **At a mid-to-large national design firm:** studying the firm's own work
  (hundreds of projects) to measure company-wide planting practice and inform
  new designs by comparing projects of similar type in similar areas.
- **At a public agency or university:** comparing internal public-works or
  facilities projects with consultant-led projects, and checking what was
  specified against standards.

The Atlas presents the data—counts, quantities, locations, project attributes,
and overlap. The "why" is the user's own takeaway; the Atlas does not author
or store design rationale.

### Flagship tasks

Every design choice in v1.0.0 is judged against two queries from a cold load,
without instructions:

1. **Projects containing `{species}`**
2. **Plants of `{type}` in `{place}`**

Because every plant result in the Atlas is anchored to the projects that list
it, a plant query always also shows where that plant was used, and a project
query always also shows what was planted there.

### Data assumptions (v1.0.0)

- **Fixtures and single dataset:** v1.0.0 continues to run on one
  organization's dataset and test fixtures (D29 stands). Account segregation
  and multi-organization hosting are out of scope.
- **Plant facts as filter criteria:** plant traits exist primarily as sort and
  filter criteria over project planting, not as standalone botanical reference
  prose. Referencing authoritative sources (P5) stays preferred wherever it
  supports the filtering needed.
- **Scope:** Washington, Oregon, and California remain the geographic scope;
  expanding beyond three states is a data addition (P4, P6).
- **Related briefs:** open briefs #84 (site conditions as a hierarchy of
  scales) and #88 (typical mature height/spread ranges) are independent
  data-model improvements that proceed on their own tracks and do not block
  v1.0.0.

## Principles

P1–P11 from [`docs/decisions.md`](../../docs/decisions.md#principles) carry
forward unchanged. Five apply with particular force in v1.0.0:

- **P1 (Files are the database):** no runtime services, API keys, or accounts;
  all filtering, spatial point-in-polygon checks, palette matching, and
  halftone binning run in the browser over static build outputs.
- **P3 (One source per fact):** modal detail views and standalone detail pages
  render from the same entry JSON and shared pure helpers; counts across the
  map, Projects panel, and Species panel come from one query function.
- **P4 (Configuration over code):** adding County, Place, or Climate class
  spatial filters later—or new plant/project facets—requires only `config/`
  and `geo/` additions.
- **P9 (Cheap, safe refinement):** every map mark, halftone ink hue, selection
  highlight, and modal surface is driven by CSS tokens and checked for WCAG
  2.2 AA contrast.
- **P10 (Weight follows the selection):** `/` loads the lean index and active
  map layers; full plant and project entries (`data/<type>/<id>.json`) load
  only when a detail modal opens, and boundary overlays load only when
  enabled.

## Decisions settled from #86

Confirmed during spec drafting and review:

- **Two simultaneous panels:** desktop shows **Projects** and **Species**
  simultaneously in the right column rather than behind a mode switch
  ([atlas.md](atlas.md#desktop-layout)).
- **v1.0.0 spatial filter tools:** **State**, **Ecoregion**, and **Drawn
  area** ship in v1.0.0; County, Place, and Climate class stay in the full
  roadmap for post-v1.0.0 ([spatial-filters.md](spatial-filters.md#spatial-filter-taxonomy)).
- **Density visualization:** a **color-coded halftone dot density map** (sharp
  hexagonal halftone dots and multi-ink rosettes, switchable against **Pins**,
  encoding project count or plant quantity) ([map-graphics.md](map-graphics.md#halftone-dot-density-mode)).
- **Percent-of-palette matching:** dual plain-language modes—**Contains ≥ X%
  of `{palette}`** (coverage, default) and **≥ X% of project is from
  `{palette}`** (compliance, by species or quantity)—with an **Include
  cultivars** toggle ([palettes.md](palettes.md#percent-of-palette-matching)).
- **Unused catalog species:** when plant filters or search are active,
  matching species with `0` matching projects appear **inline** at the bottom
  of the Species panel (`0 projects · 0 plants`) rather than hidden behind a
  disclosure ([atlas.md](atlas.md#coupled-query-model)).
- **Client type deferred:** no `clientType` field in v1.0.0; rely on
  `projectType` and tags ([atlas.md](atlas.md#cases)).
- **Workspace removed:** `/workspace/` is removed altogether; saved standard
  palettes are contributed through `/contribute/`, and ad hoc comparison
  palettes live directly in the Atlas Reference palette control
  ([migration.md](migration.md#route-and-url-migration)).
- **Rename and migration:** `plant-library` becomes **`plant-atlas`** (**Plant
  Atlas**); `/` becomes the map-first Atlas, `/map/` redirects to `/` keeping
  its query string, the top bar is **Atlas · Contribute · About**, and
  `spec/v1/library.md` and `spec/v1/map.md` are superseded
  ([migration.md](migration.md)).

## Areas

One file per area. Each has front matter naming its dependencies and the
sections Goal, Design, Cases, Done when, Open questions, and Out of scope.

| File | Covers |
|---|---|
| [`atlas.md`](atlas.md) | The map-first shell at `/`, desktop three-pane and mobile three-screen layouts, coupled Projects + Species query model, search/autocomplete, result rows, URL state |
| [`spatial-filters.md`](spatial-filters.md) | Explicit-only spatial scope, full spatial filter taxonomy, State and Ecoregion picking, Drawn area polygon/rectangle tool |
| [`map-graphics.md`](map-graphics.md) | Pins mode, color-coded halftone dot density mode (hex binning, rosette multi-ink encoding, count vs. quantity, tokens, legend, drill-down), retiring the v1 choropleth |
| [`palettes.md`](palettes.md) | Palettes as comparison references (saved standards + ad hoc), dual-mode percent-of-palette matching with cultivar toggle, UI and map display |
| [`details.md`](details.md) | Vertically scrollable Plant and Project detail modals, standalone URLs and "Open in new tab", contextual Atlas filter actions, palette-diff highlighting |
| [`migration.md`](migration.md) | `plant-library` → `plant-atlas` rename, route and query-param migration, removing `/workspace/`, top-bar streamlining, fate of every `spec/v1/` file |

## UX goals and measurable criteria

Every UX goal from issue #86 maps to a concrete check:

| # | Goal | How it is measured |
|---|---|---|
| 1 | Answer the two flagship questions in a few interactions, from a cold load, without instructions | Playwright E2E walkthroughs on desktop (`1280×800`) and phone (`360×740`): Task 1 (*Projects containing `{species}`*) and Task 2 (*Plants of `{type}` in `{place}`*) each complete in ≤ 3 user interactions from `/` with accurate map + panel updates. |
| 2 | The map is always the home surface | Opening `/` loads the Atlas directly; browsing, filtering, and opening/closing Plant and Project detail modals perform zero full-page navigations and restore exact map position, filters, and panel scroll. Verified in Playwright. |
| 3 | Show data, don't interpret it | Component and template tests confirm rows, tooltips, and legends carry only factual measures (counts, quantities, sizes, dates, shares, sample sizes) with no qualitative scores or editorial prose. |
| 4 | Predictable spatial scope | Automated test: panning and zooming the map updates `center`/`zoom` in the URL only and leaves the Projects list, Species list, counts, and halftone totals identical. Results change only on explicit filter actions. |
| 5 | Stay legible at scale | Benchmark + snapshot test with 500 generated fixture projects across WA/OR/CA: Pins cluster with zero overlapping marks at zooms 4–7; Halftone binning computes in < 50 ms with non-overlapping hex rosettes; results panels stay smooth to scroll. |
| 6 | Current state is always visible and shareable | Pure round-trip tests (`parseQuery` / `serializeQuery`) and Playwright reload test: active search, plant/project facets, states, ecoregions, drawn area, palette + threshold + mode + cultivar toggle, map mode, halftone encoding, color-by, map position, and open modal all survive reload and URL sharing. |
| 7 | Comfortable on desktop, usable on a phone | `npm run a11y` (Playwright + axe-core WCAG 2.2 AA) passes at `1280×800` (three-pane layout) and `360×740` (Filters / Map / List screens) across opening state, filtered state, halftone mode, drawn area, palette filter, and open modal, with zero horizontal overflow and ≥ 44 px (`--p-hit`) touch targets. |

## Milestones

Ordered so each milestone delivers a testable slice, starting with a pilot on
its hardest case.

| | Milestone | Builds | Areas |
|---|---|---|---|
| A1 | Atlas shell & coupled model | Coupled Projects + Species query engine (`lib/atlas-query.ts`), search autocomplete, desktop 3-pane and mobile 3-screen shell at `/`, simultaneous Projects & Species panels, explicit-only spatial scope (removing viewport filtering), URL state | [`atlas.md`](atlas.md) |
| A2 | Spatial filter tools | State & Ecoregion map pickers synced with Spatial filter section, Drawn area polygon/rectangle tool, point-in-polygon filtering (`lib/spatial.ts`), `area` URL encoding & legacy `bbox` compatibility | [`spatial-filters.md`](spatial-filters.md) |
| A3 | Halftone dot density map | Pins / Halftone mode switch, zoom-adaptive hexagonal halftone engine (`lib/halftone.ts`), count vs. quantity encoding, form / project-type / selected-species color coding, multi-ink rosettes, `--map-halftone-*` tokens, halftone legend & cell drill-down, 500-project scale test, retiring the v1 `plant-use` choropleth | [`map-graphics.md`](map-graphics.md) |
| A4 | Detail modals | Vertically scrollable Plant & Project modals fetching `data/<type>/<id>.json` on demand, URL `detail` param, "Open in new tab" to standalone pages, contextual filter actions ("Filter Atlas to this species", "Use as reference palette") | [`details.md`](details.md) |
| A5 | Reference palettes & matching | Removing palettes from top-level browsing/map points, saved standard + ad hoc reference palette picker, dual-mode percent-of-palette matching (`Contains` / `From palette`) with `Include cultivars` toggle, match % on project rows and in Project modals | [`palettes.md`](palettes.md) |
| A6 | Rename & migration | `plant-library` → `plant-atlas` rename (`config/site.json`, `package.json`, base path, storage/env fallbacks, docs), removing `/workspace/` and *Add to list* / *Open in workspace*, `/map/` → `/` query-preserving redirect, legacy query param mapping, streamlined top bar, retiring superseded `spec/v1/` files | [`migration.md`](migration.md) |

## Open questions

Collected from the area files; no part with an open question is built until
answered:

1. **Ad hoc reference project in results** — when using Project X's plant list
   as an ad hoc reference palette, decide whether Project X stays visible
   (pinned at top as `Reference` and outlined on the map as a geographic
   anchor) or is excluded from results so only *other* projects appear
   ([`palettes.md`](palettes.md#open-questions)).

## Deferred (recorded with intent)

- **Saved selection sets overlaid on the map in different colors**
  (side-by-side spatial comparison) — earmarked for **v1.1**.
- **Configurable result-row fields** — earmarked for **v1.1**.
- **Client type (`clientType`) vocabulary on projects** — deferred; v1.0.0
  relies on `projectType` and tags.
- **Additional spatial filter tools** (County, Place, Climate class —
  including USDA Hardiness Zones once PRISM terms are cleared, D33) —
  **post-v1.0.0** via configuration (`config/overlays.json`, `config/types.json`,
  `geo/`).
- **Natural-language query interface** — deferred (requires an API key, out of
  scope under P1).
- **Accounts and per-organization data segregation** — far future.

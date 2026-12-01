---
depends: [palettes, details]
---

# Migration and rename to Plant Atlas

## Goal

Cleanly rename `plant-library` to **`plant-atlas`** (**Plant Atlas**), move
the Atlas onto `/` while preserving backwards compatibility for old `/map/`
and Library URLs, streamline navigation around the map-first model, and retire
the superseded `spec/v1/` files without losing any still-open v1 items (P1,
P8, P11).

## Design

### Repository and site rename

`plant-library` becomes **`plant-atlas`** across code, configuration,
deployment, and documentation:

| Surface | Before (`v0.x` / `v1` prototype) | After (`v1.0.0`) | Compatibility / notes |
|---|---|---|---|
| Site title (`config/site.json`) | `"Plant Library"` | `"Plant Atlas"` | Description updated to describe the map-first planting atlas. |
| Base path (`config/site.json`) | `"/plant-library/"` | `"/plant-atlas/"` | Matches the renamed GitHub Pages repo path; handover checklist retains changing `base` for internal servers. |
| GitHub repository | `bardic-inspiration/plant-library` | `bardic-inspiration/plant-atlas` | Renamed in GitHub Settings; GitHub automatically redirects old git and web URLs. |
| `package.json` | `"name": "plant-library"`, `"version": "0.1.0"` | `"name": "plant-atlas"`, `"version": "1.0.0"` | — |
| Build / style metadata keys | `plant-library:overlays` | `plant-atlas:overlays` | Updated together in `lib/overlays-load.ts` and `MapView.tsx`. |
| Environment variables | `PLANT_LIBRARY_DATA`, `PLANT_LIBRARY_INBOX` | `PLANT_ATLAS_DATA`, `PLANT_ATLAS_INBOX` | Read `PLANT_ATLAS_*` first, falling back to `PLANT_LIBRARY_*` so existing local scripts keep working. |
| Browser storage keys | `plant-library:submissions` (IndexedDB / localStorage) | `plant-atlas:submissions` | On first read, if `plant-atlas:submissions` is empty and `plant-library:submissions` exists, migrate existing drafts and My submissions transparently so contributors lose nothing. (`plant-library:workspace` is retired with `/workspace/`.) |
| Index filename | `site/public/library.json` | `site/public/atlas.json` (or keep `library.json` internally) | Updating to `atlas.json` matches the rename cleanly; internal to the build and island. |
| Docs & agent rules | `README.md`, `AGENTS.md`, `docs/*.md` | Updated to "Plant Atlas" and the new routes | Every relative link continues to pass `npm run links`. |

### Route and URL migration

| Route | v1 behavior | v1.0.0 behavior |
|---|---|---|
| `/` | Standalone Library list view | **Plant Atlas** (filters + map + simultaneous Projects & Species panels). Standalone list-only page is removed. |
| `/map/` | Map view | **Redirect page to `/`**: static HTML stub with `<meta http-equiv="refresh">` fallback and a tiny inline script that forwards `location.replace(base + location.search + location.hash)`, preserving every query parameter and bookmark. |
| `/plant/<id>/` | Plant detail page | **Kept intact** as standalone page (for *Open in new tab*, deep links, print, no-JS). All facet/region links point to `/` (Atlas) instead of separate Library and Map links; *Add to list* button removed. |
| `/project/<id>/` | Project detail page | **Kept intact** as standalone page; facet/region links point to `/`; *Open in workspace* removed; *Use as reference palette* (`/?palette=project/<id>`) added. |
| `/palette/<id>/` | Palette detail page | **Kept intact** as standalone page for saved standard palettes; *Open in workspace* removed; *Open as reference palette in Atlas* (`/?palette=palette/<id>`) added. |
| `/workspace/` | Palette workspace | **Removed altogether** along with `site/src/islands/Workspace.tsx`, `lib/workspace.ts`, `AddToList`, and workspace tests/a11y checks. Compatibility (`lib/compat.ts`, `CompatPanel`) and exports/print (`lib/export.ts`, `lib/cutsheet.ts`, `/print/`) stay intact. |
| `/compare/` | Side-by-side plant or region compare | **Kept** as a secondary analysis page (not in top bar; linked from Plant modals and region summaries). |
| `/contribute/` | Contribution forms & My submissions | **Kept** in top bar (retains Submit palette form for contributing saved standards). |
| `/print/` | Printable schedules & cut sheets | **Kept** (not in top bar; linked from modals, standalone pages, and Atlas results). |
| `/about/` | About, sources, licenses, credits | **Kept** in top bar; copy updated for Plant Atlas. |
| `/styleguide/` | Component & token showcase | **Kept** (not in top bar); updated to showcase the Halftone dot density map, simultaneous rows, and detail modals. |
| `/404.html` | Not found | **Kept**; link returns to `/` (Atlas). |

#### Query parameter compatibility

`parseQuery` in `lib/filter.ts` translates legacy v1 query parameters on load
so old bookmarks and shared links land on the equivalent Plant Atlas view:

| Legacy v1 parameter | Mapped v1.0.0 behavior |
|---|---|
| `type=plant` / `type=project` / `type=palette` | Ignored gracefully (both Projects and Species are always shown; no error). |
| `bbox=west,south,east,north` | Converted to a 4-corner rectangular `area` spatial filter (built: [docs/site.md](../../docs/site.md#atlas)). |
| `project.state=WA` or `plant.usedInState=WA` | Mapped to `geo.state=WA`. |
| `project.ecoregion=2` or `plant.usedInEcoregion=2` | Mapped to `geo.ecoregion=2`. |
| `project.usesPlant=plant/acer-circinatum` | Mapped to `species=plant/acer-circinatum`. |
| `plant.usedOn=project/bothell-main-st` | Kept or mapped to a project selection / detail focus so old links remain meaningful. |
| `view=list` / `view=map` | Dropped (as in D46). |

#### Top bar navigation

Streamlined to keep the map home surface uncluttered:

- **Top bar links:** **Atlas** (`/`), **Contribute** (`/contribute/`),
  **About** (`/about/`).
- No separate *Library*, *Map*, or *Workspace* links—the brand wordmark
  (**Plant Atlas**) and **Atlas** both point to `/`.

### Fate of `spec/v1/`

When the v1.0.0 milestones land, each remaining file in `spec/v1/` is either
retired (superseded by `spec/v1.0.0/` and `docs/`) or carried forward cleanly:

| `spec/v1/` file | Status under v1.0.0 | Reason |
|---|---|---|
| [`spec/v1/library.md`](../v1/library.md) | **Retired / superseded** | The standalone list view and `/workspace/` (including its remaining unbuilt workspace-zone item) are removed. |
| [`spec/v1/map.md`](../v1/map.md) | **Retired / superseded** | Replaced by the built spatial filters ([docs/site.md](../../docs/site.md#spatial-filters)) and the Halftone mode ([docs/map.md](../../docs/map.md#halftone-mode)). The one remaining item (USDA hardiness zone layer and overlay, D33) moves to the post-v1.0.0 Climate class spatial tool backlog. |
| [`spec/v1/data-model.md`](../v1/data-model.md) | **Carried forward** (until D33 is resolved) | Tracks the sole unbuilt derived value: `geo.hardinessZone` on projects once USDA 2023 zone terms are cleared. |
| [`spec/v1/sources.md`](../v1/sources.md) | **Carried forward** | Tracks the production dataset (50 PNW natives with full P5 provenance), source survey, PDF plant-list import workflow, and image sourcing—all independent of the Atlas UI redesign. |
| [`spec/v1/submissions.md`](../v1/submissions.md) | **Carried forward** | Tracks the `folder` store and company handover questions (independent of the Atlas UI redesign). |
| [`spec/v1/README.md`](../v1/README.md) | **Updated as archive pointer** | Notes that v1 M1–M8 are built and UI evolution continues in `spec/v1.0.0/` (Plant Atlas), linking the three carried-forward files (`data-model.md`, `sources.md`, `submissions.md`). |

### Documentation updates

As each A1–A6 milestone is built, per AGENTS.md:

- Built sections are deleted from `spec/v1.0.0/` and documented in present
  tense in [`docs/site.md`](../../docs/site.md),
  [`docs/map.md`](../../docs/map.md),
  [`docs/content-model.md`](../../docs/content-model.md), and
  [`docs/workflow.md`](../../docs/workflow.md).
- Every architectural decision made during pilots gets a numbered row in
  [`docs/decisions.md`](../../docs/decisions.md).

## Cases

- Visiting `/plant-atlas/map/?plant.form=graminoid&project.state=WA`
  redirects cleanly to `/plant-atlas/?plant.form=graminoid&geo.state=WA` and
  renders Washington grasses on the Atlas.
- Visiting `/plant-atlas/?bbox=-122.6,47.3,-122.0,47.9&type=project` opens
  the Atlas with that rectangle active as a Drawn area filter and both
  Projects and Species panels populated.
- A contributor with saved submission drafts under `plant-library:submissions`
  opens `/contribute/` after the rename and sees all their drafts and My
  submissions intact.
- `npm run links` passes with zero broken Markdown or built-site links under
  `base: "/plant-atlas/"`, with `/workspace/` removed and every standalone
  detail page linking cleanly back to `/`.

## Done when

- `config/site.json`, `package.json`, `deploy.yml`, env-var loaders, storage
  helpers, and docs are updated to `plant-atlas` / **Plant Atlas** with
  fallbacks for `PLANT_LIBRARY_*` and `plant-library:submissions`.
- `/workspace/`, `Workspace.tsx`, `lib/workspace.ts`, `AddToList`, and
  *Open in workspace* links are removed cleanly with no dead links or unused
  code.
- `/map/` redirects to `/` preserving query string and hash, verified by
  Playwright.
- `lib/filter.ts` has unit tests mapping every legacy v1 query parameter
  listed above.
- Superseded `spec/v1/library.md` and `spec/v1/map.md` are retired and
  `spec/v1/README.md` points cleanly to `spec/v1.0.0/` and the carried-forward
  files.
- `npm run validate`, `npm run build`, `npm run check`, `npm test`, and
  `npm run a11y` all pass under `base: "/plant-atlas/"`.

## Open questions

None.

## Out of scope

- Changing content file paths (`content/plant/`, `content/project/`,
  `content/palette/`) or entry ID formats (entry IDs never change after merge,
  [docs/content-model.md](../../docs/content-model.md#envelope)).
- Custom domain setup beyond GitHub Pages `/plant-atlas/` (company copy sets
  its own `base` at handover).

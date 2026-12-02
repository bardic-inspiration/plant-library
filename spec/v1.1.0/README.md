# v1.1.0 stage spec — the question-bar Atlas

The design for **Plant Atlas v1.1.0**. It is a UX reset: it settles how a
reader asks a question and reads the answer, with as little functionality
as that takes. Features return later, one at a time, on top of an interface
that already works.

The interface has three parts:

- **one sentence of drop-downs** that states the question;
- **one ranked list** that answers it;
- **one map** that draws the same answer, with any list rows the reader
  clicks overlaid as colored layers.

The layers take up the item #86 set aside for v1.1: *saved selection sets
overlaid on the map in different colors*.

This folder follows the repo's stage-spec convention
([`spec/v1/README.md`](../v1/README.md)): it holds only unbuilt design, and
each PR that builds a part deletes it here, describes what now exists in
[`docs/`](../../docs/README.md), and records decisions in
[`docs/decisions.md`](../../docs/decisions.md).

**Reference prototype:**
[`tests/fixtures/atlas-prototype/`](../../tests/fixtures/atlas-prototype/README.md),
a single-file page on the library's fixture projects plus 420 generated
ones, showing the sentence, the list, the layers, and the density map
working together. Where this spec and the prototype differ, the spec wins.

## Why v1.0.0 is being reworked

v1.0.0 (A1–A6) passes its own checks but doesn't answer the questions it
was built for. It asked for a lot of functionality before the interface
was worked out:

- **Four jobs are scattered across three places.** *Scope* (which projects
  and plants count) sits in the filter rail; *subject* (what is listed) is
  fixed as two stacked panels; *measure* (projects or plants) hides in each
  panel's sort and the map's *Size* select; *display* sits in the map
  toolbar. Nothing tells the reader how a filter relates to the lists or
  the map.
- **The filter tree offers the same idea several times.** `geo.state`,
  `project.state`, and `plant.usedInState` all filter by state; `species`,
  `project.usesPlant`, and `plant.usedOn` all filter by species.
- **"Where most" has no answer.** Nothing ranks places.
- **The halftone can't read as density.** The engine (D76) draws dots only
  in cells that hold a project, so at the library's scale it is a set of
  isolated marks.
- **Projects above Species doesn't work** as a layout.

## Flagship questions

The interface is judged against four questions from a cold load, without
instructions:

1. **Projects containing `{species}`**
2. **Plants of `{type}` in `{place}`**
3. **Where are we using `{species}` the most?** (for example, Oregon white oak)
4. **What are the most common `{form}` species in `{ecoregion}`?** (for
   example, shrubs in the Central California Foothills and Coastal
   Mountains)

Each reads as one sentence in the question bar, and the list and the map
answer it together.

## Principles

P1–P11 from [`docs/decisions.md`](../../docs/decisions.md#principles) carry
forward. In particular:

- **P1 (Files are the database):** the rankings, the density field, and the
  layers are computed in the browser from the static index.
- **P3 (One source per fact):** one query function feeds the list, the map,
  the legend, and every layer.
- **P9 (Cheap, safe refinement):** layer inks, the density texture, and dot
  sizes are tokens, checked for contrast in both themes.

## Decisions settled

Settled with the owner on the prototype:

- **A sentence of drop-downs replaces the filter tree**
  ([question.md](question.md)).
- **One ranked list replaces the two panels**, in the prototype's row
  format ([list-and-layers.md](list-and-layers.md#rows)).
- **Places are a subject**: *Show places by ecoregion or state* ranks
  places, which answers "where most".
- **Ecoregions are the regions.** No named regions; ecoregions are the
  more relevant unit for planting, and states stay for the broad cut.
- **Clicked rows become map layers**, each in its own color
  ([list-and-layers.md](list-and-layers.md#layers)).
- **Density is a continuous halftone field** ([density.md](density.md)).
- **A scale fixture comes with the spec**, built from the prototype's
  generator ([density.md](density.md#scale-fixture)).
- **Compare and palettes are removed**: the `/compare/` page, the palette
  pages, and reference-palette matching go
  ([retirement.md](retirement.md#removed)).
- **Core first.** Anything the four questions don't need is out of v1.1.0
  and may return later as its own feature
  ([retirement.md](retirement.md#out-of-the-interface)).

Proposed by this spec, from the prototype, to confirm in review:

- At most **six layers**, one per ink, in a fixed order.
- Each layer is its own **halftone screen at its own angle**, overprinted,
  so overlaps mix color.
- **Color on the map means layers only.** With no layers the map is one
  ink; form and project type stay as badges in the list.
- **Clicking a row toggles its layer and nothing else.**
- Picking a species while *Show* is *species* switches *Show* to *places*.
- The default measure is **number of projects**.

## Before building: the live site

The draft site on GitHub Pages is stale: both A6 deploys failed at
`deploy-pages`, so it still serves A5's build, with the Workspace and the
v1 map. Two repository settings block a working deploy:

- The repository is still named `plant-library`, while `base` is
  `/plant-atlas/` and [docs/workflow.md](../../docs/workflow.md#ci) and D85
  say it was renamed, so every asset would load from the wrong path.
- A legacy *pages build and deployment* workflow runs and fails on every
  push, which usually means Settings → Pages is set to *Deploy from a
  branch* instead of *GitHub Actions*.

Fix both before B1, so each milestone can be seen live.

## Areas

| File | Covers |
|---|---|
| [question.md](question.md) | The sentence, the subjects, the measure, places, URL state, mobile |
| [list-and-layers.md](list-and-layers.md) | The ranked list and its rows; rows as layers; chips, legend, scale, preview, URL |
| [density.md](density.md) | The smoothed halftone field, layer screens, the *Projects* display, hover and click, the scale fixture |
| [retirement.md](retirement.md) | What is removed, what leaves the interface for now, what stays, and how old links map |

## UX goals and measurable criteria

| # | Goal | How it is measured |
|---|---|---|
| 1 | Answer the four flagship questions from a cold load, without instructions | Playwright walkthroughs at `1280×800` and `360×740` on the scale fixture: each question completes in ≤ 3 interactions from `/` (one drop-down pick is one interaction), with the list's first row and the legend checked against expected values. |
| 2 | One question, one answer | A unit test checks that the headline count, the rows' figures, and the legend's totals agree for every subject and measure, with and without layers. |
| 3 | Show data, don't interpret it | Rows, the legend, and tooltips carry only counts, quantities, and distances; template tests confirm no scores or editorial words. |
| 4 | Predictable scope | Panning and zooming change only `center` and `zoom`; the list and the legend's totals stay identical. |
| 5 | Legible at scale | On the scale fixture and 500 generated projects at `1280×800`: one layer's field computes in < 50 ms and six in < 200 ms (a worker is allowed); dots within a screen never overlap; empty land shows the texture. |
| 6 | State is shareable | `parseAtlasQuery` / `serializeAtlasQuery` round-trip the sentence, the layers in slot order, the scale, the display, and the camera; a Playwright reload restores the same list, layers, and legend. |
| 7 | Comfortable on desktop, usable on a phone | `npm run a11y` (axe, WCAG 2.2 AA) at both sizes in: opening state, a filled sentence, three layers, the *Projects* display, an open modal. Rows are toggle buttons with `aria-pressed`; layers are never named by color alone; targets are at least `--hit-size`; no horizontal overflow. |

## Milestones

| | Milestone | Builds |
|---|---|---|
| B1 | Question model (pilot) | The pure query and URL changes in `lib/atlas-query.ts`: `show`, `group`, `measure`, the single `in` place, the place ranking, layers evaluated under the current question, and old-link mapping. Hardest case: a layer whose row no longer matches the changed question. |
| B2 | Question bar and ranked list | The sentence and the one list, desktop and phone, replacing the filter rail and both panels, with row details. |
| B3 | Density field (pilot) | `lib/density.ts`, its rendering in MapLibre, the legend, hover and click, and the scale fixture data root. Hardest cases: six overlapping layers within the time budget; redrawing as the camera moves. |
| B4 | Layers | Row selection, inks, chips, preview, the scale switch, the *Projects* display with layers, layer URL state. |
| B5 | Retirement | Removing compare, palettes, and everything [retirement.md](retirement.md) takes out of the interface; docs; E2E and a11y for the goals above. |

## Open questions

None.

## Deferred (recorded with intent)

Each may return as its own feature once the core interface is built:

- More conditions on the question (traits such as height, sun, moisture,
  bloom; project status, size, year; tags).
- Search with autocomplete that fills the sentence.
- Counties as places.
- Drawn areas, map overlays, and picking regions on the map.
- The single-species native-range tint.
- Example questions under the sentence.
- Comparing projects with a reference palette.
- Saved, named layer sets; configurable row fields; a coastline-clipped
  density surface; natural-language questions.

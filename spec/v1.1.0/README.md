# v1.1.0 stage spec — the question-bar Atlas

The design for **Plant Atlas v1.1.0**. It keeps v1.0.0's purpose and data
model and replaces the way a reader asks a question. The filter tree, the
two stacked results panels, and the map toolbar's display options give way
to three parts:

- **one sentence of drop-downs** that states the question;
- **one ranked list** that answers it;
- **one map** that draws the same answer, with any list rows the reader
  clicks overlaid as colored layers.

It also takes up the item #86 earmarked for v1.1: *saved selection sets
overlaid on the map in different colors*.

This folder follows the repo's stage-spec convention
([`spec/v1/README.md`](../v1/README.md)): it holds only unbuilt design, and
each PR that builds a part deletes it here, describes what now exists in
[`docs/`](../../docs/README.md), and records decisions in
[`docs/decisions.md`](../../docs/decisions.md). Parts with an open question
are not built until it is answered.

**Reference prototype:**
[`tests/fixtures/atlas-prototype/`](../../tests/fixtures/atlas-prototype/README.md),
a single-file page on the library's fixture projects plus 420 generated
ones. It shows the sentence, the list, the layers, and the density map
working together. Where this spec and the prototype differ, the spec wins.

## Why v1.0.0 is being reworked

v1.0.0 (A1–A6) passes its own checks, but a review against its purpose
found that it doesn't answer the questions it was built for:

- **Four different jobs are scattered across three places.** *Scope*
  (which projects and plants count) sits in the filter rail; *subject*
  (what is listed) is fixed as two stacked panels; *measure* (projects or
  plants) hides in each panel's sort and in the map's *Size* select;
  *display* (pins, halftone, color) sits in the map toolbar. Nothing tells
  the reader how a filter relates to the lists or the map.
- **The filter tree offers the same idea several times.** `geo.state`,
  `project.state`, and `plant.usedInState` all filter by state;
  `species`, `project.usesPlant`, and `plant.usedOn` all filter by
  species. The tree holds about 30 facets in one column.
- **"Where most" has no answer.** For *in what locations are we using
  Oregon white oak the most?* the Projects panel sorts by name, the map
  shows isolated marks, and nothing ranks places.
- **The halftone can't read as density.** The engine (D76) draws a dot only
  in a cell that holds a project, on a 22 px grid. At the library's scale
  that is a set of isolated marks, the same as pins in a different shape.
- **Projects above Species doesn't work** as a layout: two short lists,
  each with its own scroll and sort, and the map between them and the
  filters.

## What v1.1.0 is

The same reader and purpose as v1.0.0 ([its README](../v1.0.0/README.md#what-plant-atlas-is)):
a landscape architect studying what was planted where, across many
projects. The Atlas shows the data; the reader draws the conclusions.

### Flagship questions

Every design choice is judged against four questions from a cold load,
without instructions. The first two carry over from v1.0.0; the last two
come from the owner's review.

1. **Projects containing `{species}`**
2. **Plants of `{type}` in `{place}`**
3. **Where are we using `{species}` the most?** (for example, Oregon white oak)
4. **What are the most common `{form}` species in `{region}`?** (for example,
   shrubs in Northern California)

Each one reads as one sentence in the question bar, and the list and the map
answer it together.

## Principles

P1–P11 from [`docs/decisions.md`](../../docs/decisions.md#principles) carry
forward unchanged. These apply with particular force:

- **P1 (Files are the database):** the density field, the layers, and the
  place rankings are all computed in the browser from the static index.
- **P3 (One source per fact):** one query function feeds the list, the map,
  the legend, and every layer; the list's totals and the map's legend can't
  disagree.
- **P4 (Configuration over code):** named regions, the sentence's optional
  conditions, and the example questions come from `config/`.
- **P9 (Cheap, safe refinement):** layer inks, the density texture, and the
  dot sizes are tokens, checked for contrast in both themes.
- **P10 (Weight follows the selection):** unchanged from v1.0.0.

## Decisions settled

Settled with the owner on the prototype:

- **A sentence of drop-downs replaces the filter tree.** No checkbox tree;
  each part of the question is a drop-down that reads as part of a
  sentence ([question.md](question.md)).
- **One ranked list replaces the two panels.** Its subject is whatever the
  sentence's *Show* says; rows keep the prototype's format: rank, name,
  bar, and figures ([list-and-layers.md](list-and-layers.md#rows)).
- **Places are a subject.** *Show places by county, ecoregion, or state*
  ranks places by the measure, which answers "where most".
- **Clicked rows become map layers.** Clicking rows selects them; each
  selected row is drawn on the map as its own layer in its own color
  ([list-and-layers.md](list-and-layers.md#layers)).
- **Density is a continuous halftone field.** Every point of the screen
  over land gets a dot, sized by the measure smoothed over the
  neighborhood ([density.md](density.md)).
- **A scale fixture comes with the spec.** The prototype's generator
  supplies enough projects to judge density; v1.1.0 turns it into a data
  root the real site builds from ([density.md](density.md#scale-fixture)).

Proposed by this spec, from the prototype, to be confirmed in review:

- At most **six layers**, one per ink, with the inks in a fixed order.
- Each layer is its own **halftone screen at its own angle**, overprinted
  (multiply on light, screen on dark), so overlaps mix color instead of
  hiding each other.
- **Color on the map means layers only.** The *Color* select (form,
  project type, selected species) and its rosettes go; form and type stay
  as badges and accents in the list.
- **Clicking a row toggles its layer and nothing else.** Narrowing the
  question happens in the sentence, or through a row's own trailing action.
- Picking a species while *Show* is *species* switches *Show* to *places*,
  since a one-row species list answers nothing.
- The default measure is **number of projects**, as v1.0.0's default sort
  was *Most projects*.

## Before building: the live site

The draft site on GitHub Pages is stale. Both A6 deploys failed at
`deploy-pages` ("No artifacts named github-pages"), so the site still
serves A5's build, with the Workspace and the v1 map that A6 removed. Two
things block a working deploy, and both are repository settings only the
owner can change:

- The repository is still named `plant-library`, while `base` is
  `/plant-atlas/` and [docs/workflow.md](../../docs/workflow.md#ci) and D85
  say it was renamed. Pages serves the repository at `/plant-library/`, so
  every asset would load from the wrong path.
- A legacy *pages build and deployment* workflow also runs and fails on
  every push, which usually means Settings → Pages is set to *Deploy from
  a branch* instead of *GitHub Actions*.

Fix both before B1, so each v1.1.0 milestone can be seen live.

## Areas

| File | Covers |
|---|---|
| [question.md](question.md) | The sentence: its parts, the subjects, the measure, places and named regions, optional conditions, search, examples, URL state, mobile |
| [list-and-layers.md](list-and-layers.md) | The ranked list and its rows; selecting rows as layers; layer chips, legend, scale, and URL; details and narrowing from a row |
| [density.md](density.md) | The smoothed halftone field, layer screens and overprinting, the *Projects* (pins) display, hover and click, the scale fixture |
| [retirement.md](retirement.md) | What v1.0.0 parts are replaced, kept, or removed, and how old links map |

## UX goals and measurable criteria

| # | Goal | How it is measured |
|---|---|---|
| 1 | Answer the four flagship questions from a cold load, without instructions | Playwright walkthroughs at `1280×800` and `360×740`, on the scale fixture: each question completes in ≤ 3 interactions from `/` (picking a value in one drop-down is one interaction), with the list's first row and the map's legend checked against expected values. |
| 2 | One question, one answer | The list's headline count, the sum of its rows' figures, and the map legend's totals come from one query result; a unit test checks they agree for every subject and measure, with and without layers. |
| 3 | Show data, don't interpret it | Rows, the legend, and tooltips carry only counts, quantities, sizes, shares, and distances; template tests confirm no scores or editorial words. |
| 4 | Predictable scope | Panning and zooming change only `center` and `zoom`: the list, its counts, and the legend's totals stay identical (the smoothing distance shown in the legend may change with zoom; the totals may not). |
| 5 | Legible at scale | On the scale fixture and 500 generated projects at `1280×800`: one layer's field computes in < 50 ms and six layers in < 200 ms (a worker is allowed); dots within one screen never overlap; empty land shows the texture, so "none" is visibly different from "not drawn". |
| 6 | State is visible and shareable | `parseAtlasQuery` / `serializeAtlasQuery` round-trip every sentence part, the layers in slot order, the scale, the display, and the camera; a Playwright reload restores the same list, layers, and legend. |
| 7 | Comfortable on desktop, usable on a phone | `npm run a11y` (axe, WCAG 2.2 AA) at both sizes in: opening state, a filled sentence, three layers, the *Projects* display, and an open modal. Rows are toggle buttons with `aria-pressed`; layer identity never relies on color alone (chip text, legend text, and the row swatch name it); every target is at least `--hit-size`; no horizontal overflow. |

## Milestones

Each starts with its hardest case.

| | Milestone | Builds |
|---|---|---|
| B1 | Question model (pilot) | The pure query and URL changes in `lib/atlas-query.ts`: `show`, `group`, `measure`, the single `in` place with named regions from `config/`, the place ranking, layers evaluated under the current question, and mapping v1.0.0 parameters into the sentence ([question.md](question.md#url-state), [retirement.md](retirement.md#old-links)). Hardest cases: a layer whose row no longer matches the changed question; several v1.0.0 states in one link. |
| B2 | Question bar and ranked list | The sentence and the one list, desktop and phone, replacing the filter rail and both panels; optional conditions; search filling the sentence; example questions; row details and narrowing ([question.md](question.md), [list-and-layers.md](list-and-layers.md#rows)). |
| B3 | Density field (pilot) | `lib/density.ts` (lattice, smoothing, screens, scale), its rendering in MapLibre, the legend, hover and click, and the scale fixture data root; retires the hex binning engine ([density.md](density.md)). Hardest cases: six overlapping layers within the time budget; redrawing while the camera moves. |
| B4 | Layers | Row selection, inks, chips, hover preview, *Map top six*, the scale switch, the *Projects* display with layers, and layer URL state ([list-and-layers.md](list-and-layers.md#layers)). |
| B5 | Carry-overs and retirement | The reference palette, drawn area, and map region picking in the new sentence; removing what [retirement.md](retirement.md) retires; docs; E2E and a11y for the goals above. |

## Open questions

1. **Named regions.** Which regions ship (Northern California, Southern
   California, Western Washington, Puget Sound, the Bay Area, …), and how
   is each defined: a list of counties, a set of ecoregions, or a polygon
   in `geo/`? The prototype's latitude cuts are placeholders.
   ([question.md](question.md#places))
2. **The leftover v1 pages.** Do `/compare/` (linked from every plant
   page) and `/palette/<id>/` stay, fold into the Atlas, or go?
   ([retirement.md](retirement.md#pages))
3. **The reference palette.** Does palette matching become a clause of the
   sentence ("projects containing ≥ 75% of `{palette}`"), as this spec
   proposes, or a separate comparison mode beside it?
   ([question.md](question.md#reference-palette))

## Deferred (recorded with intent)

- **Saved, named layer sets** (a reader's own comparison kept for later)
  beyond what the URL already holds.
- **Configurable result-row fields** — still earmarked from #86.
- **County, Place, and Climate class as drawn overlays** and their map
  picking — the sentence can already name a county; drawing and picking the
  boundaries stays post-v1.1.0, as in v1.0.0.
- **A density surface clipped to a coastline from the basemap** rather than
  to the state outlines.
- **Natural-language questions** — still deferred (P1).

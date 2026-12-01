# The question bar

## Purpose

One sentence of drop-downs states the whole question: what to list, which
plants and projects count, where, and how to rank. It replaces the Filters
rail, the filter tree, the active-filter chips, and the panels' sort menus.

## The sentence

> Show **[species ▾]** using **[any species ▾]** of form **[any form ▾]** in
> **[all three states ▾]** on **[any project type ▾]** ranked by **[number of
> projects ▾]** **[+ condition]**

- **Show** — the list's subject: *species*, *projects*, or *places*. With
  *places*, a second drop-down beside it picks the grouping: *by county*,
  *by ecoregion*, or *by state*.
- **using** — one species, from a combobox over the library's species
  (common and botanical names, synonyms matched as v1.0.0's search does).
  Empty reads *any species*. Picking a species while *Show* is *species*
  switches *Show* to *places*.
- **of form** — the plant form, or *any form*.
- **in** — one place ([Places](#places)), or *all three states*.
- **on** — the project type, or *any project type*.
- **ranked by** — the measure ([The measure](#the-measure)).
- **+ condition** — adds one more clause
  ([Optional conditions](#optional-conditions)).

A drop-down holding a value other than its *any* default is marked (the
accent tint and border, as the prototype shows), and a combobox or clause
with a value has a clear button. The sentence wraps onto as many lines as
it needs; its words between drop-downs stay plain text, so it reads aloud
as a sentence. Each drop-down is a native `<select>` or an ARIA combobox
with a visible label for assistive technology that matches its words
(*Show*, *Species*, *Plant form*, *Place*, *Project type*, *Rank by*).

Below the sentence, a row of **example questions** (from
`config/atlas-examples.json`) fills the whole sentence in one click, so a
cold load shows what the Atlas can answer. The flagship questions are the
first examples.

## The query

The sentence is a v1.0.0 query with fewer, clearer parts, evaluated by the
same function (`lib/atlas-query.ts`, P3):

- **Scope:** *in*, *on*, and project-facet conditions narrow the projects.
- **Plant filter:** *using*, *of form*, and plant-facet conditions narrow
  the plants. As in v1.0.0, with a plant filter a project passes when it
  lists a matching plant, and its matched plants and their quantity are
  what it contributes.
- **Result:** the passing projects, the matching species over them, and
  (new) the places over them, each with its project count and plant
  total.

The result also keeps the **scope's projects before the plant filter**, so
a species layer can still be drawn when the plant filter has moved on
([layers](list-and-layers.md#what-a-layer-draws)).

## The measure

- For *species* and *places*: **number of projects** (default) or **plants
  planted**.
- For *projects*: **plants planted** (default for this subject) or
  **matching species** (how many of the matching species the project
  lists).

The measure ranks the list, sizes the bars, and sizes the map's dots, so
the list and the map always rank the same thing. Ties break by the other
figure, then by name.

## Places

*in* takes exactly one place, grouped in its menu:

- **States** — Washington, Oregon, California.
- **Named regions** — from `config/regions.json`: an id, a label, and a
  definition. The definition's form is [open question 1](README.md#open-questions).
- **Ecoregions** — those with projects in the library.
- **Counties** — those with projects in the library.
- **Drawn area…** — opens the v1.0.0 drawing tool on the map; the finished
  area fills *in* as *Drawn area* (the `area` rules of
  [docs/map.md](../../docs/map.md#drawn-area) are unchanged).

One place keeps the sentence readable. Comparing places is what layers are
for: *Show places by county* and click three counties.

When *in* changes, the map frames the passing projects of that place (or
the three states for *all three states*); after that, panning and zooming
are the reader's and never change results.

With the States or Ecoregions overlay on, clicking a region on the map
sets *in* to that region, replacing the place; a region with no projects
says so for a few seconds and changes nothing (as D75).

## Optional conditions

*+ condition* opens a menu of every other facet the index lists, grouped
as **Plants** (height, spread, size class, sun, moisture, bloom color,
bloom month, foliage, life cycle, family, genus), **Projects** (status,
completed, size, landscape architect), and **Tags**, each with the count
of values in use. Picking one adds a clause to the sentence:

> … **where** [Sun ▾] **is** [full sun, part shade ▾] **×**

- A clause's value drop-down allows several values, ORed, shown as a
  comma list; clauses AND with each other and with the sentence.
- Each value shows the count of projects (project facets) or used species
  (plant facets) that choosing it would give, as the tree does now.
- A facet already in the sentence (state, ecoregion, county, form, project
  type, species) is not offered again. `plant.usedInState`,
  `plant.usedInCounty`, `plant.usedInEcoregion`, `plant.usedOn`, and
  `project.usesPlant` are not offered at all: *in* and *using* say the
  same thing.
- New facets reach the menu by configuration, as now (P4).

## Reference palette

Proposed, pending [open question 3](README.md#open-questions): palette
matching becomes a clause on projects.

> … **containing ≥** [75% ▾] **of** [King County Natives ▾] [by species ▾]
> [☐ cultivars count as their species] **×**

Every matching rule from D82 stays (*Contains* and *From palette*, by
species or quantity, the cultivar toggle, the reference anchor); only its
control moves from the rail into the sentence.

## Search

A compact search field at the top bar's end ("Find a plant, project, or
place") keeps v1.0.0's autocomplete and combined suggestions (D72, D73),
but its picks **fill the sentence** instead of checking boxes: a species
fills *using*, a place fills *in*, a form or type fills its drop-down, a
trait adds a clause, and "grasses in Washington" fills *of form* and *in*
at once. A project opens its detail modal. Enter with no suggestion adds a
*matching "…"* text clause (`q`).

## URL state

`parseAtlasQuery` and `serializeAtlasQuery` stay canonical (keys sorted,
defaults left out). New and changed keys:

| Key | Values | Default |
|---|---|---|
| `show` | `species`, `projects`, `places` | `species` |
| `group` | `county`, `eco`, `state` (only with `show=places`) | `county` |
| `measure` | `projects`, `plants`, `species` (the last only with `show=projects`) | per subject |
| `in` | `state:<id>`, `region:<id>`, `eco:<id>`, `county:<fips>`, `area` (with `area=`) | none |
| `species`, `plant.form`, `project.projectType` | as v1.0.0, one value each | none |
| `plant.*`, `project.*`, `tag.*` | the conditions, as v1.0.0 | none |
| `palette`, `paletteMin`, `paletteMode`, `paletteCultivars` | as v1.0.0 | — |
| `layer`, `scale`, `map` | see [list-and-layers.md](list-and-layers.md#layer-url-state) | — |

A sentence change pushes a history entry; Back and Forward restore the
whole sentence. How v1.0.0 links map in is in
[retirement.md](retirement.md#old-links).

## Mobile

Below 64rem the sentence collapses to its own text as one tappable summary
("Species · shrub · Northern California · by projects"), which opens the
full sentence in a sheet with the same drop-downs and a *Done* button. Under
it, a two-tab bar switches **Map** and **List** (each tab at least
`--hit-size`), replacing the three Filters / Map / List screens. The list tab
shows the layer chips above the rows; the map tab shows the legend closed
by default, as now. Switching tabs never resets the sentence, the list's
scroll, or the camera.

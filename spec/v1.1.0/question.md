# The question bar

## Purpose

One sentence of drop-downs states the whole question: what to list, which
plants and projects count, where, and how to rank. It replaces the Filters
rail, the filter tree, the active-filter chips, and the panels' sort menus.

## The sentence

> Show **[species ▾]** using **[any species ▾]** of form **[any form ▾]** in
> **[all three states ▾]** on **[any project type ▾]** ranked by **[number of
> projects ▾]**

- **Show** — the list's subject: *species*, *projects*, or *places*. With
  *places*, a second drop-down beside it picks the grouping: *by
  ecoregion* (default) or *by state*.
- **using** — one species, from a combobox over the library's species
  (common and botanical names, synonyms matched as v1.0.0's search does).
  Empty reads *any species*. Picking a species while *Show* is *species*
  switches *Show* to *places*.
- **of form** — the plant form, or *any form*.
- **in** — one place ([Places](#places)), or *all three states*.
- **on** — the project type, or *any project type*.
- **ranked by** — the measure ([The measure](#the-measure)).

A drop-down holding a value other than its *any* default is marked (the
accent tint and border, as the prototype shows), and the species combobox
has a clear button when it holds a species. The sentence wraps onto as many
lines as it needs, and the words between drop-downs stay plain text, so it
reads aloud as a sentence. Each drop-down is a native `<select>` (the
species field an ARIA combobox) with an accessible name matching its words:
*Show*, *Group places by*, *Species*, *Plant form*, *Place*, *Project
type*, *Rank by*.

## The query

The sentence is evaluated by one function (`lib/atlas-query.ts`, P3):

- **Scope:** *in* and *on* narrow the projects.
- **Plant filter:** *using* and *of form* narrow the plants. As in v1.0.0,
  with a plant filter a project passes when it lists a matching plant, and
  its matched plants and their quantity are what it contributes. Matching
  species no passing project lists stay at the bottom of the species list
  at `0 projects · 0 plants`.
- **Result:** the passing projects, the matching species over them, and the
  places over them, each with its project count and plant total.

The result also keeps the scope's projects before the plant filter, so a
species layer can still be drawn after the plant filter changes
([layers](list-and-layers.md#what-a-layer-draws)).

## The measure

- For *species* and *places*: **number of projects** (default) or **plants
  planted**.
- For *projects*: **plants planted** (default for this subject) or
  **matching species**.

The measure ranks the list, sizes the bars, and sizes the map's dots, so
the list and the map always rank the same thing. Ties break by the other
figure, then by name.

## Places

*in* takes exactly one place, grouped in its menu:

- **States** — Washington, Oregon, California.
- **Ecoregions** — those with projects in the library, by name.

One place keeps the sentence readable; places are compared as layers
(*Show places by ecoregion*, then click three of them).

When *in* changes, the map frames the passing projects (or the three
states for *all three states*). After that, panning and zooming are the
reader's and never change results.

## URL state

`parseAtlasQuery` and `serializeAtlasQuery` stay canonical (keys sorted,
defaults left out):

| Key | Values | Default |
|---|---|---|
| `show` | `species`, `projects`, `places` | `species` |
| `group` | `eco`, `state` (only with `show=places`) | `eco` |
| `measure` | `projects`, `plants`, `species` (the last only with `show=projects`) | per subject |
| `in` | `state:<id>`, `eco:<id>` | none |
| `species` | `plant/<id>`, one value | none |
| `plant.form`, `project.projectType` | one value each | none |
| `layer`, `scale`, `map` | see [list-and-layers.md](list-and-layers.md#layer-url-state) | — |
| `center`, `zoom`, `detail` | as v1.0.0 | — |

A sentence change pushes a history entry; Back and Forward restore the
whole sentence. How v1.0.0 links map in is in
[retirement.md](retirement.md#old-links).

## Mobile

Below 64rem the sentence collapses to one tappable summary of itself
("Species · shrub · Puget Lowland · by projects"), which opens the full
sentence in a sheet with the same drop-downs and a *Done* button. Under it,
a two-tab bar switches **Map** and **List** (each tab at least
`--hit-size`), replacing the three Filters / Map / List screens. The List
tab shows the layer chips above the rows; the Map tab shows the legend
closed by default. Switching tabs never resets the sentence, the list's
scroll, or the camera.

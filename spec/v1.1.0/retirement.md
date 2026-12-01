# What changes from v1.0.0

## Purpose

Which v1.0.0 parts the question bar replaces, which it keeps, and which go,
so each milestone knows what it removes and nothing is dropped by
accident.

## Parts

| v1.0.0 part | v1.1.0 |
|---|---|
| Filters rail, *Hide filters*, the filter tree (`lib/filter-tree.ts` and its components) | **Removed.** The sentence and its optional conditions ([question.md](question.md)). |
| Active-filter chips and *Clear all* | **Removed.** Each drop-down shows its own value and clear button; the example *Everything* resets the sentence. |
| Projects panel over Species panel, each with sort and height toggle | **Replaced** by one ranked list whose subject is *Show* ([list-and-layers.md](list-and-layers.md)). |
| Panel sorts (Name, Size, Completed year, Plant taxa count, Botanical name, Common name, Height) | **Removed** from the list. The list ranks by the measure; the other orders are deferred with configurable rows. |
| Structured search and combined suggestions (D72, D73) | **Kept**, moved to the top bar; picks fill the sentence ([question.md](question.md#search)). |
| State and Ecoregion multi-select (`geo.state`, `geo.ecoregion`) | **Replaced** by the single *in* place; several places are compared as layers. |
| `project.state`, `project.county`, `project.place`, `project.ecoregion`, `plant.usedIn*`, `plant.usedOn`, `project.usesPlant` as filters | **Removed** as filters; *in* and *using* cover them. The facets stay in the index for other uses. |
| Drawn area tool and `area` (D74, D75) | **Kept**, as *in: Drawn area…*. |
| Region picking on the map | **Kept**: a click sets *in*. |
| Overlays panel (States, Ecoregions, Counties) | **Kept** behind *Overlays*. |
| *Pins \| Halftone* switch | **Replaced** by *Density \| Projects*. |
| Halftone *Size* select | **Removed**; the sentence's measure sizes the dots. |
| Halftone *Color* select (form, project type, selected species, single ink) and rosettes | **Removed**; map color means layers. |
| Hex binning engine (`lib/halftone.ts`), tiers, `cellLookup`, cell tip, cell popover and drill-down (D76–D78) | **Replaced** by `lib/density.ts`, hover, and the click popover ([density.md](density.md)). |
| `--map-halftone-*` tokens | **Replaced** by `--map-density-*` and `--map-layer-1…6`. |
| Native-range tint for one species (D77) | **Kept**: with *using* set, its native states are tinted under the field. |
| Pins, clusters, project popover (D79) | **Kept** as the *Projects* display. |
| Detail modals (D80, D81) | **Kept**; reached from each row's *Details*. |
| Reference palette control and matching (D82, D83) | **Matching kept**; the control becomes a sentence clause, pending [open question 3](README.md#open-questions). |
| Unused catalog species at `0 projects` (inline in the Species panel) | **Kept** in the species list under a plant filter, below the ranked rows. |
| Mobile Filters / Map / List screens | **Replaced** by the sentence sheet and Map / List tabs ([question.md](question.md#mobile)). |
| Explicit-only spatial scope (pan and zoom never filter) | **Kept.** |
| No-JavaScript and no-WebGL fallbacks | **Kept**: without JavaScript the page lists projects and species as now; without WebGL the sentence and list work and the map pane says why it is empty. |

## Pages

The Atlas at `/`, `/plant/<id>/`, `/project/<id>/`, `/contribute/`,
`/about/`, `/print/`, `/styleguide/`, and the `/map/` redirect are
unchanged. Two v1 pages are left from before v1.0.0 and are [open question
2](README.md#open-questions):

- `/compare/` — two plants or two regions side by side, linked from every
  plant page. Layers now compare any number of species or places on the
  map, which covers much of what it was for.
- `/palette/<id>/` — a saved standard's page, which v1.0.0 kept out of
  browsing but did not remove.

## Old links

v1.0.0 links keep working: `parseAtlasQuery` maps their parameters into
the sentence, and the canonical URL written back uses the new keys.

| v1.0.0 | v1.1.0 |
|---|---|
| one `geo.state`, `project.state`, or `plant.usedInState` value | `in=state:<id>` |
| one `geo.ecoregion` or `project.ecoregion` value | `in=eco:<id>` |
| one `project.county` or `plant.usedInCounty` value | `in=county:<fips>` |
| several place values | the first becomes `in`; the rest become place layers, in order, up to six |
| `area` (or legacy `bbox`) | `in=area` with `area` |
| several `species` values | the first becomes *using*; the rest become species layers |
| `match=all` | dropped (one species) |
| several `plant.form` or `project.projectType` values | the first fills the drop-down; the rest are dropped, and the page says so once |
| `sortProjects`, `sortSpecies` | dropped |
| `map=halftone`, `encode`, `color` | dropped (density is the default display; `encode=quantity` becomes `measure=plants`) |
| `overlays`, `center`, `zoom`, `detail`, `palette*`, `q`, `tag.*`, other `plant.*` and `project.*` | unchanged |

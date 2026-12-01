# What changes from v1.0.0

## Purpose

Which v1.0.0 parts go for good, which leave the interface until they return
as features, and which stay, so each milestone knows what it removes and
nothing is dropped by accident.

## Removed

Gone from the site, with their code, tests, and docs:

- **`/compare/`** (`Compare.tsx`, `lib/compare.ts`, its CSS, and the
  *Compare* links on plant pages).
- **Palette pages** (`/palette/<id>/`) and every link to them.
- **Reference-palette matching** (`lib/palette-match.ts`, the Reference
  palette control, match figures on rows, the *In palette* badge, the
  Project modal's palette comparison, the map's match popover and anchor
  ring, and the `palette*` URL keys; D82, D83).

Palette entries in `content/palette/` and their type and contribution form
are content and are left alone; v1.1.0 only stops showing them in the
Atlas and on pages.

## Out of the interface

Removed from the Atlas in v1.1.0 because the four flagship questions don't
need them. Their UI and any code only they use are deleted; each may come
back later as its own feature (README, *Deferred*).

| v1.0.0 part | Note |
|---|---|
| Filters rail, *Hide filters*, the filter tree (`lib/filter-tree.ts` and its components), active-filter chips, *Clear all* | Replaced by the sentence. |
| Trait, project, and tag facets as filters (height, sun, moisture, bloom, status, size, year, tags, …) | Stay in the index; not in the sentence yet. |
| `project.state`, `project.county`, `project.place`, `project.ecoregion`, `plant.usedIn*`, `plant.usedOn`, `project.usesPlant` as filters | *in* and *using* cover them. |
| Structured search, autocomplete, combined suggestions (D72, D73) | |
| Panel sorts other than the measure | |
| Counties as a place | |
| Drawn area tool and `area` (D74, D75) | |
| Overlays panel and region picking on the map | |
| Native-range tint (D77) | |
| Halftone *Size* and *Color* selects, rosettes, the hex binning engine (`lib/halftone.ts`), cell tip, popover, and drill-down (D76–D78), `--map-halftone-*` tokens | Replaced by the density field ([density.md](density.md)). |
| Pins colored by project type | Pins are one ink, or layer inks. |

## Kept

- The two coupled lists' query engine, reshaped as [question.md](question.md#the-query) describes.
- Pins, clustering, and the project popover (D79), as the *Projects* display.
- Detail modals (D80, D81), reached from each row's *Details*.
- Explicit-only spatial scope: pan and zoom never change results.
- The no-JavaScript list and the no-WebGL message.
- `/`, `/plant/<id>/`, `/project/<id>/`, `/contribute/`, `/about/`,
  `/print/`, `/styleguide/`, and the `/map/` redirect.

## Old links

v1.0.0 links keep working: `parseAtlasQuery` maps what it can into the
sentence and drops the rest; the canonical URL written back uses the new
keys.

| v1.0.0 | v1.1.0 |
|---|---|
| one `geo.state`, `project.state`, or `plant.usedInState` value | `in=state:<id>` |
| one `geo.ecoregion`, `project.ecoregion`, or `plant.usedInEcoregion` value | `in=eco:<id>` |
| several state or ecoregion values | the first becomes `in`; the rest become place layers, in order, up to six |
| several `species` values | the first becomes *using*; the rest become species layers |
| several `plant.form` or `project.projectType` values | the first fills the drop-down |
| `encode=quantity` | `measure=plants` |
| `center`, `zoom`, `detail` | unchanged |
| anything else (`q`, `area`, `bbox`, county, trait, tag, `palette*`, `sort*`, `match`, `map=halftone`, `color`, `overlays`) | dropped |

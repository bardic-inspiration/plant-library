---
depends: [atlas]
---

# Spatial filters

## Goal

Make spatial filtering explicit, predictable, and effortless on the map and in
the filter rail: panning and zooming only move the camera, while **State**,
**Ecoregion**, and **Drawn area** define the spatial scope in v1.0.0—with the
architecture ready to add County, Place, and Climate class later through
configuration (P3, P4, P6).

## Design

### Explicit-only spatial scope

- **The viewport is never a filter.** Panning, zooming, or resizing the map
  updates `center` and `zoom` in the URL only. The Projects panel, Species
  panel, facet counts, and halftone totals never change when the camera moves
  (UX Goal 4).
- The v1 "Results in view" viewport-coupled panel is removed.
- Every active spatial constraint is visible in three places at once:
  1. Drawn on the map in the selection style (`--map-selection`, crisp outline
     + subtle tint).
  2. Listed as a removable chip at the top of the Filters rail.
  3. Held in the URL query string.

### Spatial filter taxonomy

The full set of spatial filter tools planned for Plant Atlas, and which ship
in v1.0.0:

| Spatial tool | Status | Boundary / geometry | Filter key | Notes |
|---|---|---|---|---|
| **State** | **Ships in v1.0.0** | `geo/states.topojson` (Census TIGER, committed) | `geo.state` | Two-letter postal codes (`WA`, `OR`, `CA`). Pickable on map and checkable in Filters. |
| **Ecoregion** | **Ships in v1.0.0** | `geo/ecoregions.topojson` (EPA Level III, committed) | `geo.ecoregion` | EPA Level III codes. Pickable on map and checkable in Filters. |
| **Drawn area** | **Ships in v1.0.0** | User-drawn polygon or rectangle on the map | `area` | Filters projects by point-in-polygon over `location`. |
| **County** | Post-v1.0.0 | `geo/counties.topojson` (already committed for derivation) | `geo.county` | County derivation and detail-page display remain intact; omitted from v1.0.0 spatial tools to keep the map controls uncluttered. |
| **Place (city / CDP)** | Post-v1.0.0 | `geo/places.topojson` (derivation-only; too large for browser overlay, D30) | `geo.place` | Place derivation and `"Portland, OR"` display remain intact; future filter via autocomplete search without shipping polygons. |
| **Climate class** | Post-v1.0.0 | USDA 2023 Hardiness Zones (blocked on PRISM terms, D33) and/or Köppen-Geiger / aridity classes (needs P5 source survey) | `geo.zone` / `geo.climate` | Unlocks queries like *"in dry climates"* once a cleared boundary layer is committed to `geo/` and registered in `config/overlays.json`. |

### State and Ecoregion picking

State and Ecoregion filters work identically whether set from the Filters rail
or clicked directly on the map:

- **Overlays on the map:** `config/overlays.json` keeps `states` and
  `ecoregions` as selectable boundary overlays (drawn under the basemap water
  layer so shoreline shapes stay clean, D41). Clicking a region toggles its id
  in `geo.state` or `geo.ecoregion`.
- **Overlay visibility on link open:** opening a URL with `geo.state` or
  `geo.ecoregion` selected automatically enables the corresponding boundary
  overlay so the selected region is visible on the map (carrying forward D52).
- **Multiple selectable overlays active:** if both States and Ecoregions are
  toggled on and the user clicks a point on the map, a lightweight disambiguator
  popover offers the two regions under the cursor (top overlay first, e.g.
  *State: Washington* / *Ecoregion: Puget Lowland*) rather than guessing (D50).
- **Empty regions:** clicking a region that contains no projects in the
  dataset either does nothing or shows a brief status ("No projects in this
  region") without creating a broken state; regions with projects toggle
  immediately.
- **Combining multiple selections:** multiple states OR together (`WA` or
  `OR`); multiple ecoregions OR together. Different spatial tools AND
  together—for example, `geo.state=WA` AND `geo.ecoregion=3` (Willamette
  Valley) selects projects in the Washington portion of the Willamette Valley.

### Drawn area tool

Replaces v1's rectangle-only box filter with a full **Drawn area** tool suited
to irregular West Coast geography (watersheds, coastal corridors, metro
basins):

- **Activation:** a *Draw area* button on the map toolbar (and inside the
  Spatial section of the Filters rail) enters drawing mode with a clear
  in-canvas banner: *"Click to place corners · Double-click or press Enter to
  finish · Backspace undoes · Esc cancels"* and a mode toggle between
  **Polygon** (default) and **Rectangle** (drag).
- **Drawing a polygon:**
  - Click places vertices (`>= 3` required, capped at 64 vertices so URLs stay
    compact).
  - Hovering near the first vertex snaps and highlights it to close the loop;
    double-clicking or pressing Enter also closes it.
  - Backspace removes the last placed vertex; Escape cancels without changing
    active filters.
  - Self-intersecting polygons are either prevented on vertex placement or
    handled consistently by the even-odd ray-casting rule (documented and
    tested in `lib/spatial.ts`).
- **Drawing a rectangle:** click-and-drag draws an axis-aligned rectangle
  stored as its four corner vertices in `area` (same representation as any
  polygon, so one code path handles both).
- **Keyboard equivalent (accessibility):** inside the Spatial section of the
  Filters rail, *Use current map frame as drawn area* creates an explicit,
  removable four-corner `area` polygon from the map's current bounds (or the
  user may enter west/south/east/north coordinates). Once created, it is a
  static filter chip—moving the map afterward does not move the area.
- **Visual representation:** drawn over the basemap and boundary overlays and
  under project pins / halftone dots, using `--map-selection` with a crisp
  2px dashed or solid outline (`--map-line-mark`) and translucent tint
  (`--map-selection-opacity`), plus a subtle clear button on the chip and in
  the map toolbar (*Clear drawn area*).
- **Cardinality in v1.0.0:** one active drawn area at a time. Starting a new
  draw replaces the existing drawn area upon completion (cancelling keeps the
  existing one).
- **Point-in-polygon filtering (`lib/spatial.ts`):** pure TypeScript
  ray-casting check (`pointInPolygon(lon, lat, ring)`) with a bounding-box
  fast reject, shared by `queryAtlas`, facet counts, and tests. Projects whose
  `location` lies inside or on the boundary of the polygon pass; plants pass
  through their projects ([atlas.md](atlas.md#coupled-query-model)).
- **URL encoding:** `area=<lon1>,<lat1>;<lon2>,<lat2>;...` with coordinates
  rounded to 4 decimal places (~10 m), omitting the repeated closing vertex.
  Malformed rings (`< 3` vertices, non-finite numbers, out-of-range
  coordinates) are silently dropped on parse. Legacy `bbox=w,s,e,n` URLs from
  v1 parse cleanly into the equivalent 4-corner `area` rectangle
  ([migration.md](migration.md#query-parameter-compatibility)).

## Cases

- Picking Washington on the map sets `geo.state=WA`, highlights WA on the map,
  checks Washington in the Filters rail, adds a *State: Washington* chip, and
  scopes both Projects and Species panels to WA.
- Picking two ecoregions (Puget Lowland and Coast Range) ORs them; adding
  `geo.state=OR` ANDs with them, leaving only projects in Oregon's Coast
  Range.
- Drawing a diagonal polygon along the I-5 corridor from Olympia to Eugene
  includes projects inside the polygon and excludes projects outside it even
  when inside the polygon's bounding box.
- Panning the map to Southern California while `geo.state=WA` is active keeps
  the WA projects and species unchanged in both right-hand panels.
- Reloading a URL containing `area=...` redraws the exact polygon on the map
  and restores the exact Projects and Species results.
- Opening a legacy v1 URL with `?bbox=-122.6,47.3,-122.0,47.9` converts it to
  an active rectangular drawn area and filters identically.

## Done when

- `lib/spatial.ts` has unit tests for point-in-polygon (convex, concave,
  diagonal, boundary edge, bounding-box miss), `area` parse/serialize
  round-trips, malformed input rejection, and legacy `bbox` conversion.
- Playwright E2E tests verify picking a state on the map, picking an ecoregion
  from the filter rail, drawing a polygon/rectangle on the map, using the
  keyboard frame-to-area action, and confirming pan/zoom leaves results
  unchanged.
- `npm run a11y` passes with an active state selection, ecoregion overlay, and
  drawn area at `1280×800` and `360×740`.

## Open questions

None. (County, Place, and Climate class are explicitly deferred post-v1.0.0;
USDA Hardiness Zone terms remain tracked in [`spec/v1/map.md`](../v1/map.md#open-questions).)

## Out of scope

- County, Place, and Climate class spatial filter tools in v1.0.0 (deferred
  post-v1.0.0 via configuration).
- Multiple simultaneous drawn polygons, boolean subtraction (holes), or
  dragging individual vertices after closing a polygon.
- Importing or exporting GeoJSON/KML/Shapefile boundaries in the browser.
- Geocoding, address search, or routing.

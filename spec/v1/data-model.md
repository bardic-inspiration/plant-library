---
depends: []
---

# Data model

## Goal

Define what the library stores: plants, projects, and palettes, the links
between them, and what is computed rather than stored. The model has to carry
the project's real complexity, which is in the data, the geography, and the
analysis built on them (P2, P3, P5, P6).

## Design

The envelope, the `plant`, `project`, and `palette` types, plant lists with
their refs and unsourced names, and every derived value but one are built;
see [docs/content-model.md](../../docs/content-model.md) and
[docs/geography.md](../../docs/geography.md#derivation). What remains is a
project's hardiness zone:

| On | Derived | From |
|---|---|---|
| Project | `geo.hardinessZone` | From the zone layer once it is added (below); `use.zones` waits on it |

### The hardiness zone layer

Carried here from the retired `spec/v1/map.md` (D85), since the zone is the
only thing that still needs it. The state, county, place, and ecoregion
layers are built ([docs/geography.md](../../docs/geography.md)); the zone
layer is the one left:

| Layer | Source | Used for |
|---|---|---|
| Hardiness zones | USDA 2023 map | `geo.hardinessZone`, and later the Atlas's Climate class spatial tool |

It is processed like the others (clipped to the three states, simplified to
the same tolerance, committed as TopoJSON, recorded in `geo/README.md`, its
source registered), once its terms are read. Its overlay and spatial filter
are the post-v1.0.0 Climate class tool
([spec/v1.0.0/README.md](../v1.0.0/README.md#deferred-recorded-with-intent)),
added through `config/overlays.json` with no code (P4).

## Done when

- `lib/derive.ts` has a test for `geo.hardinessZone`, on points near zone
  lines, as the other layers have.

## Open questions

- **Hardiness zone data terms** (published through PRISM at Oregon State,
  D33), and whether half zones are fine enough at a simplification that
  keeps the file small ([sources.md](sources.md#source-survey)).

## Out of scope

Nursery availability and container sizes as structured data, maintenance
requirements, pest and disease data, Sunset climate zones (proprietary),
plant range polygons, project site polygons (a project is a point, D40),
and per-plant planting density.

---
depends: [palettes]
---

# Detail modals and standalone pages

## Goal

Let users inspect complete Plant and Project details directly over the live
Plant Atlas without losing their map position, active filters, or panel
scroll—while preserving standalone `/plant/<id>/` and `/project/<id>/` URLs
for opening in a new tab, deep linking, printing, and no-JS access (P3, P7,
P10, UX Goal 2).

## Design

The modal shell is built: the dialog and its header, focus, dismissal,
`detail` URL and history, and the on-demand entry loader
([docs/site.md](../../docs/site.md#detail-modals), D80). What follows is the
modals' contents.

### Shared presentation

- **Single presentation source (P3, P7):** modal body sections and standalone
  Astro pages share the same pure data-formatting helpers and UI components
  (`Schedule`, `CompatPanel`, trait groups, image gallery, field notes) so
  facts, units, and wording never drift between modal and standalone views.

### Plant modal contents

Presents the complete plant record ([docs/site.md](../../docs/site.md#plant-page)),
with Atlas-specific contextual actions at the top:

- **Atlas actions bar:**
  - **`Filter Atlas to this species`**: closes the modal and sets
    `species=plant/<id>` on the live Atlas (or adds it to the current species
    selection).
  - **`Print cut sheet`** (`/print/?plants=plant/<id>`), **`Entry as JSON`**,
    and **`Suggest edit / add photo`** (`/contribute/?…`).
- **Body (vertical scroll):**
  - Summary, pinned + gallery images (with credit and license), description.
  - **Used on** (projects listing this species, quantity, year, small location
    map, state totals, outside-native-range note, completion-year totals, and
    *Often planted with* companions—each project or companion row clicking
    through to switch the modal to that entry in place!).
  - **Traits table** (Size and habit, Site, Seasonal interest with bloom
    calendar, Ecology, Uses; clicking any trait value closes the modal and
    applies that trait filter on the live Atlas!).
  - **Sources**, further reading, and field notes.

### Project modal contents

Presents the complete project record ([docs/site.md](../../docs/site.md#project-page)),
with Atlas-specific contextual actions at the top:

- **Atlas actions bar:**
  - **`Use plant list as reference palette`**: closes the modal and loads
    `palette=project/<id>` in the Reference palette filter
    ([palettes.md](palettes.md#reference-palette-sources)).
  - **`Schedule as CSV`**, **`Print schedule`**, **`Entry as JSON`**, and
    **`Suggest edit`**.
- **Body (vertical scroll):**
  - Facts table (landscape architect, client when present, type, size,
    budget / cost per acre when present, status, completion, place, county,
    state, ecoregion—clicking a filterable fact such as architect, type,
    state, or ecoregion closes the modal and applies it on the live Atlas!).
  - Small location map (compact `MapView`).
  - **Palette comparison summary** (shown only when a reference palette filter
    is currently active in the Atlas; see below).
  - **Plant schedule** (grouped by form, unsourced names last; clicking any
    species switches the modal in place to that Plant's modal with a back
    breadcrumb to return to the Project!).
  - List summary (taxa, unsourced count, total quantity, native share, mix by
    form and life cycle), compatibility panel, and field notes.

### Palette comparison in Project modals

When a reference palette filter is active on the Atlas and the user opens a
Project modal:

- A compact comparison bar sits directly above the plant schedule showing the
  project's match percentage and exact fraction
  ([palettes.md](palettes.md#percent-of-palette-matching)).
- **Missing from project:** a collapsible list of reference palette species
  absent from this project (clickable to inspect each plant).
- **Schedule highlights:** rows whose species belong to the reference palette
  carry a crisp `In palette` badge (text label, never color alone).

### Standalone pages

`/plant/<id>/`, `/project/<id>/`, and `/palette/<id>/` continue to be built
as full static HTML pages:

- Reached via *Open in new tab* in any modal, direct URLs, bookmarks, print
  links, or no-JS navigation.
- Every facet/region link on a standalone page points back to `/` with the
  Atlas query string (replacing v1's separate Library and Map links with one
  Atlas link, [migration.md](migration.md#route-and-url-migration)).
- Navigating within a modal updates `detail=...` cleanly, while clicking *Open
  in new tab* opens the standalone route directly.

## Cases

- Opening a Project modal from the right panel, scrolling down its 40-species
  schedule, clicking a species to inspect it, pressing Back to return to the
  Project modal, then pressing Escape returns to the Atlas with the exact same
  map center, zoom, filters, and right-panel scroll position.
- Clicking *Open in new tab* on a Plant modal opens `/plant/<id>/` in a new
  tab showing identical traits, sources, and usage figures.
- Clicking *Use plant list as reference palette* inside a Project modal closes
  the modal, loads that project as the reference palette, and re-ranks the
  Projects panel by palette match %.
- Opening a shared URL `/?geo.state=WA&detail=plant/acer-circinatum` loads the
  Atlas filtered to Washington with *Acer circinatum*'s modal open on top;
  closing the modal reveals the Washington-filtered Atlas underneath.
- Clicking *State: Oregon* inside a Project modal closes the modal and adds
  `geo.state=OR` to the Atlas filters without a full page reload.

## Done when

- Playwright E2E verifies opening Plant and Project modals from both panels
  and map popovers, *Open in new tab* target URLs, contextual Atlas filter
  actions, and zero map/filter/scroll reset on close.
- `npm run a11y` checks an open Plant modal and an open Project modal at both
  `1280×800` and `360×740`.

## Open questions

None.

## Out of scope

- Editing plant or project records directly inside a modal (contributions go
  through `/contribute/` and PR review, P1).
- Side-by-side dual modals comparing two projects simultaneously inside one
  dialog (use `/compare/` or v1.1 selection-set overlay).

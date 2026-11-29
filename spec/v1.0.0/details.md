---
depends: [atlas, palettes]
---

# Detail modals and standalone pages

## Goal

Let users inspect complete Plant and Project details directly over the live
Plant Atlas without losing their map position, active filters, or panel
scroll—while preserving standalone `/plant/<id>/` and `/project/<id>/` URLs
for opening in a new tab, deep linking, printing, and no-JS access (P3, P7,
P10, UX Goal 2).

## Design

### Modal behavior and layout

Clicking any Project row, Species row, or map popover *Open details* trigger
opens a **vertically scrollable modal dialog** over the Atlas:

- **Element & accessibility:** uses a native `<dialog>` (or ARIA `role="dialog"`
  with `aria-modal="true"` and `aria-labelledby`), trapping keyboard focus
  while open, closing on `Escape`, backdrop click, or the top-right *Close*
  button, and returning focus to the exact row or map control that opened it.
- **Dimensions & scroll:**
  - Desktop (`>= 64rem`): centered sheet (`max-width: 54rem`, `max-height:
    calc(100dvh - 4rem)`), crisp white surface, 1px black border, square
    corners, subtle dimmed backdrop (`--modal-backdrop`), sticky header bar,
    and an independently scrollable body.
  - Mobile (`< 64rem`): full-viewport vertically scrollable sheet with sticky
    top bar (*Close* + *Open in new tab*).
- **Sticky modal header:**
  - Entry title (styled botanical name + primary common name for a plant;
    project name + place/state for a project) and type/form accent indicator.
  - **`Open in new tab`** link pointing to the standalone URL
    (`/plant/<id>/` or `/project/<id>/`, `target="_blank" rel="noopener"`).
  - **`Close`** button (`×`, accessible label, `>= 44px` hit target).
- **State preservation:** the map canvas, active filters, and both right-hand
  panels stay mounted underneath; closing the modal leaves camera position,
  zoom, and panel scroll untouched.

### URL synchronization and on-demand loading

- **URL param (`detail`):** opening a modal sets `detail=plant/<id>` or
  `detail=project/<id>` in the Atlas URL via `history.pushState` (preserving
  every other query parameter). Clicking the browser Back button closes the
  modal without leaving the Atlas; sharing or reloading a URL with `detail`
  reopens the Atlas with the modal already open (UX Goal 6).
- **On-demand fetch (P10):** opening a modal fetches the entry's full static
  JSON (`data/<type>/<id>.json`, already emitted by `build:index`), caching it
  in memory for the session so reopening is instant. A lightweight skeleton
  (or instant header from the already-loaded index record) displays while
  fetching; a failed fetch shows a clear error with a retry button and the
  standalone page link.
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
  - **`Open in workspace`** (`/workspace/?list=…`), **`Schedule as CSV`**,
    **`Print schedule`**, **`Entry as JSON`**, and **`Suggest edit`**.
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
  project's match percentage and exact fraction (per the chosen rule in
  [palettes.md](palettes.md#percent-of-palette-matching--design-proposals)).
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

- Modal component has unit/DOM tests covering open/close, Escape and backdrop
  dismiss, focus trap and focus return, `detail` URL push/pop, in-modal
  cross-entry navigation, and failed-fetch fallback.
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

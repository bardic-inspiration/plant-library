# Architecture

Plant Atlas is files plus a static site: JSON entries in `content/` are validated and derived at build time into static JSON/CSV/map artifacts, and Astro renders HTML pages with Preact islands for interactive views (the Atlas, contribution forms, compare, print, and compact maps).

## Layout

```
content/<type>/<id>.json           entries: plants, projects, palettes
assets/images/plant/<id>/<n>.*     plant images
schemas/                           JSON Schemas (2020-12) for entries, config, submissions, results
config/                            site.json, types.json, vocab.json, sources.json, overlays.json
geo/                               simplified TopoJSON boundary layers (states, counties, places, ecoregions)
lib/                               shared pure rules (used by scripts, site islands, and tests)
scripts/                           npm script entry points
site/                              Astro project (src/, public/, astro.config.mjs)
tests/                             Vitest suites; tests/fixtures/library is the test data root
docs/                              architecture, overview, and reference plant-list PDFs
spec/                              pointer to the active tracking issue (v1.1-brief.md)
.claude/, .github/                 session hook/skills; CI and deploy workflows
```

## Stack

TypeScript on Node 22, Astro 7 (static output) + Preact 11 islands, Ajv (JSON Schema 2020-12), MiniSearch, `marked`, plain CSS with design tokens + Stylelint, Montserrat (`@fontsource/montserrat`), `topojson-client`, MapLibre GL JS + PMTiles, `opentype.js` (SDF map glyphs), Lucide icons, Vitest, Playwright + axe-core.

## Build pipeline

1. **`lib/library.ts`** loads `config/`, `schemas/`, and `content/` (or `PLANT_ATLAS_DATA`), and runs all validation rules (`lib/validate.ts`).
2. **`lib/build-data.ts`** derives computed values (geography, usage counts, compatibility, companions), resolves refs/back-refs, extracts facets, and builds index records once per process.
3. **`npm run build:index`** writes `site/public/atlas.json`, per-entry `site/public/data/<type>/<id>.json`, CSV schedules (`<id>.csv`), detail views (`<id>.view.json`), and copies `assets/`. Output is sorted and timestamp-free (deterministic).
4. **`npm run build:map`** builds the MapLibre style from CSS tokens (`site/src/styles/tokens/map.css`), generates Montserrat SDF glyphs, and publishes trimmed TopoJSON overlays to `site/public/map/`.
5. **`astro build --root site`** renders static HTML into `site/dist/`.

All internal URLs go through `lib/site.ts` using `base` from `config/site.json`.

## Client-safe boundary

`lib/` holds all domain rules; `scripts/` are thin CLI wrappers. Modules in `lib/` without Node imports are imported directly by Preact islands in `site/src/`. `lib/detail-view.ts` builds detail view payloads at build time (`<id>.view.json`) so modals load on demand without bundling build-only code.

## Scripts

| Script | Does |
|---|---|
| `validate` | Schema, ref, citation, and fixture validation (exits 1 on error) |
| `build:index`, `build:map`, `build` | Index/data artifacts, map style/glyphs/overlays, then Astro static build |
| `dev`, `preview` | Astro dev server; static server for `site/dist` with HTTP range requests |
| `build:fixtures`, `dev:fixtures` | Same as above using `PLANT_ATLAS_DATA=tests/fixtures/library` |
| `check` | `tsc --noEmit`, Stylelint, and `scripts/links.ts` |
| `links` | Checks relative Markdown links in the repo and internal links in `site/dist` |
| `test` | Vitest unit & DOM test suite |
| `a11y`, `e2e`, `snapshots` | Playwright axe-core WCAG 2.2 AA checks, E2E walkthroughs, and visual snapshots |
| `attribution` | Regenerates `ATTRIBUTION.md` (`-- --check` fails when stale) |
| `coverage` | Lists unsourced plant names and non-commercial dependencies |
| `geo` | Rebuilds TopoJSON layers in `geo/` from TIGER/EPA sources (manual, not part of build) |
| `basemap` | Cuts Protomaps PMTiles extract into `site/public/basemap/` (needs Go; run in `deploy.yml`) |
| `inbox` | Submission triage CLI (`list`, `check`, `import`, `image`, `close`, `compare`) |

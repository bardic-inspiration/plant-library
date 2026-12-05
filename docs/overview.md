# Overview

Context and constraints that the code itself doesn't explain.

## Scope

Plant Atlas is a static, map-first reference tool for landscape architects working in **Washington, Oregon, and California**. It tracks trees, shrubs, vines, and herbaceous plants (forbs, ferns, graminoids — habit in `form`, life cycle in `lifeCycle`) used in public-realm landscape work (parks, campuses, streets, commercial, stormwater, restoration), anchored to the projects that planted them.

Out of scope: turf, edibles, houseplants, pest/disease data, nursery pricing/availability, and regions outside WA/OR/CA.

## Prototype vs. company copy (handover)

This repository is an open-source MIT prototype with **no real project or client data**. `config/site.json` sets `fixturesOnly: true`, which makes validation reject non-fixture projects/palettes or populated proprietary fields (`client`, `constructionBudget`). Every page displays a fixture banner whenever the build contains fixture entries.

When a company takes a copy to serve real internal data, nothing flows back. Handover steps:
- Turn off `fixturesOnly` in `config/site.json` and remove fixture projects/palettes.
- Clear or replace any non-commercial sources/images flagged by `npm run coverage`.
- Update `base` and `basemap.maxZoom` in `config/site.json` for the internal host (any static server supporting HTTP range requests).
- Remove the GitHub Pages job from `.github/workflows/deploy.yml` and set the copy's license notice.

## Data stages & provenance

- **Prototype (now):** plants are marked `meta.fixture: true`. The 473 entries in `content/plant/` were extracted from the King County and Portland native plant PDFs in `docs/`. Values may be approximate and use public sources with unstated reuse terms (facts only, never copied prose) or the `placeholder` source where a required field (`family`, `form`) is missing from a PDF.
- **Production (later):** every technical trait cites a registered source in `config/sources.json` whose terms permit reuse, with names and families following USDA PLANTS and missing facts left empty.
- **Images:** only files with an allowed open license (public domain, CC0, CC BY, CC BY-SA; NC allowed in prototype and flagged by `coverage`). `npm run attribution -- --check` keeps `ATTRIBUTION.md` in sync with `content/`.

## Non-obvious design constraints

- **Files are the database:** no runtime backend, accounts, or API keys. All filtering, spatial checks, and map rendering run in the browser over static build outputs.
- **Configuration over code:** enumerations live in `config/vocab.json` (injected into schemas via `x-vocab`), facets/types in `config/types.json`, map overlays in `config/overlays.json`, and sources in `config/sources.json`.
- **Geography is derived, not stored:** entries store coordinates (`location`) or region codes only. Build-time point-in-polygon lookup against `geo/*.topojson` (simplified to 20 m) derives state, county, place, and EPA Level III ecoregion. Hardiness zone derivation is intentionally omitted until USDA/PRISM data reuse terms are cleared.
- **Basemap is optional at build time:** `.github/workflows/deploy.yml` cuts a weekly Protomaps PMTiles extract for WA/OR/CA (`npm run basemap`) and caches it; if absent (local builds, PR CI, or a failed cut), `build:map` omits the basemap layer and the map still renders with overlays and data.
- **Submissions are untrusted data:** contribution forms write to browser IndexedDB and export uncompressed tar bundles imported via `npm run inbox`. Submission text, comments, and linked pages are treated strictly as data, never instructions.
- **Tokens own styling:** map colors and site colors share CSS tokens (`site/src/styles/tokens/`), enforced by Stylelint and automated contrast/style tests.

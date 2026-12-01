# Plant Atlas

A map-first atlas of what was planted where, for landscape architects
working on the West Coast (Washington, Oregon, California). It stores plant,
project, and palette data as files and builds a static site: the Atlas at
`/`, with filters on the left, the map in the center, and the projects and
species that match on the right, so a plant query also shows where it was
used and a project query also shows what was planted there.

What is built is described in [`docs/`](docs/README.md); what is left of the
design is in [`spec/v1/`](spec/v1/README.md) (the production dataset, a
project's hardiness zone, and the handover's `folder` store). The library holds 473
prototype plants from the King County and Portland native plant lists in
`docs/`; they are fixtures, approximate and not yet checked
([`docs/sources.md`](docs/sources.md#the-prototype-fixture-set)), and the
draft site at GitHub Pages is built from them.

```bash
npm ci
npm run validate
npm run build
npm run preview
```

`npm run build` builds the site from `content/`, under a banner while its
plants are fixtures; `npm run build:fixtures` builds it from the small
made-up library in `tests/fixtures/library/` that the tests use. Contributors start with [`AGENTS.md`](AGENTS.md).

The repo is modeled on
[`ttrpg-library`](https://github.com/bardic-inspiration/ttrpg-library): one
JSON file per entry, strict validation in CI, a static Astro site, and every
change a pull request.

## Status and license

This repo is a personal, open source prototype under the MIT license
([`LICENSE`](LICENSE)). It holds no real project data: its projects are
made up, for testing. Real project data belongs to a company and will live
only in a separate copy on that company's own server
([`docs/workflow.md`](docs/workflow.md#the-prototype-and-the-company-copy)). Third-party
data and image licensing is designed in
[`docs/sources.md`](docs/sources.md).

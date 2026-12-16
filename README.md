# Plant Atlas

A map-first static atlas of what was planted where, for West Coast (WA, OR, CA) landscape architects. Plant, project, and palette data live as JSON files in `content/`; Astro + Preact build a static site with zero runtime services.

```bash
npm ci
npm run validate
npm run build
npm run preview
```

`npm run build` builds from `content/` (473 prototype fixture plants from King County and Portland native plant lists, plus fictional projects/palettes, shown under a fixture banner). `npm run build:fixtures` builds from the smaller test library in `tests/fixtures/library/`.

## Docs

- [`docs/architecture.md`](docs/architecture.md) — repo layout, stack, build pipeline, scripts
- [`docs/overview.md`](docs/overview.md) — scope, prototype vs. handover model, data stages, and design constraints
- [`spec/v1.1-brief.md`](spec/v1.1-brief.md) — points to the question-bar Atlas tracking issue ([#146](https://github.com/bardic-inspiration/plant-library/issues/146))
- [`AGENTS.md`](AGENTS.md) — contributor / agent rules

## License

MIT ([`LICENSE`](LICENSE)). This repo is a personal, open-source prototype with no real project data; see [`docs/overview.md`](docs/overview.md) for the handover model and [`ATTRIBUTION.md`](ATTRIBUTION.md) for third-party data/image credits.

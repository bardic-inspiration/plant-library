# Atlas question prototype

A throwaway, single-file prototype of the question-bar Atlas that
[spec/v1.1.0](../../../spec/v1.1.0/README.md) describes. It is the visual and
behavioral reference for that spec: where the spec and the prototype differ,
the spec wins.

| File | What it is |
|---|---|
| `index.html` | The prototype: the sentence of drop-downs, one ranked list, rows that become colored map layers, and the smoothed halftone density map, drawn on a canvas with no map library |
| `data.json` | Its data: the library's fixture projects, 420 generated projects, the plants they list, simplified state outlines, and labels |
| `generate.ts` | Writes `data.json` from the built index and `geo/`, with a fixed seed |

## Run it

The page fetches `data.json`, so serve the folder rather than opening the
file:

```bash
npx tsx -e "import('./lib/serve.ts').then((m) => m.serve('tests/fixtures/atlas-prototype', '/', 4322)).then((r) => console.log(r.url))"
```

## Regenerate the data

```bash
npm run build:index
```

```bash
npx tsx tests/fixtures/atlas-prototype/generate.ts
```

The same seed always gives the same projects as long as the library's
fixture projects and `geo/` don't change.

## The generated projects

They are made up and exist only to give the density map enough points to
judge. Each one:

- sits near one of about 40 West Coast cities, weighted toward the large
  metros, and takes its state, county, and ecoregion from `geo/`;
- lists 6 to 18 plants, drawn by how often the fixture projects use each plant in
  the same state, ecoregion, and project type, with quantities drawn in a
  range set by the plant's form.

The library has no native-range data (every plant is sourced from the
Portland and King County lists), so the generator weights about a dozen
familiar Northwest species toward Washington and Oregon by hand. Without
that, Oregon white oak copies a quirk of two fixture projects and lands
mostly in Los Angeles.

The named regions in the prototype's place menu (Northern California,
Southern California, Western Washington) are rough latitude and longitude
cuts, standing in for the configured regions the spec calls for.

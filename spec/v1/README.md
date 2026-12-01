# v1 stage spec (archive)

The design for Plant Library v1, now **Plant Atlas**. Milestones M1–M8 are
built, and the v1 interface (the list view, the `/map/` view, and the
workspace) has been replaced by the map-first Atlas, whose design is
[`spec/v1.0.0/`](../v1.0.0/README.md) and whose built form is described in
[`docs/`](../../docs/README.md). This folder now holds only the v1 parts the
Atlas didn't supersede, carried forward until they are built
([D85](../../docs/decisions.md)):

| File | Covers |
|---|---|
| [`data-model.md`](data-model.md) | A project's hardiness zone and the zone layer it needs, waiting on the zone data's terms (D33) |
| [`sources.md`](sources.md) | The source survey, the production dataset (a later stage), the PDF plant-list import workflow, image sourcing |
| [`submissions.md`](submissions.md) | The `folder` store, and the handover questions |

The superseded `library.md` (the list view and workspace) and `map.md` (the
v1 map, whose hardiness zone layer moved to `data-model.md`) are retired.
The stage spec convention still holds: the PR that builds a part deletes it
here and describes what now exists in `docs/`, and the stage is finished
when only this README is left. Its principles (P1–P11) are in
[`docs/decisions.md`](../../docs/decisions.md#principles).

## What the library is (v1)

Plant Atlas reframes these around the map
([spec/v1.0.0](../v1.0.0/README.md#what-plant-atlas-is)); the scope, the
prototype, and the data stages below still hold.

A static site, built from files in this repo, for landscape architects:

- **Look plants up** by name or by criteria (form, life cycle, size, sun,
  soil, moisture, hardiness, bloom, native status).
- **Build plant palettes**, check that their plants suit each other and a
  site, and mock up plant lists with quantities as a design tool.
- **Track use**: which plants went on which projects, and where.
- **See it on a map**: projects, regions, and how a plant's use is
  distributed across them.
- **Contribute**: colleagues add photos, projects, corrections, and their
  professional opinion through forms. A routine checks each submission and
  integrates it through a pull request.

### Subject matter and scope

- Trees, shrubs, vines, and herbaceous plants (forbs, ferns, and
  graminoids), whether perennial, biennial, or annual, used in landscape
  architecture. Habit (form) and life cycle are recorded separately.
- Washington, Oregon, and California.
- Species grown by West Coast wholesale landscape nurseries and native plant
  nurseries.
- Native and climate-adapted species suited to ecologically minded work.
- Public-realm use first: parks, campuses, streets, commercial landscapes,
  stormwater, and restoration.

Out of scope for v1: turf, edibles, houseplants, pest and disease
data, nursery pricing and availability, and any region outside the three
states.

### Prototype first

This repo is the owner's personal, open source prototype, MIT licensed. It
holds no real project data: projects here are made up, and the fields that
would be proprietary are left blank. When the prototype is ready, it is
copied, the copy's ownership passes to the company, and real project data
goes only into that copy, served from an internal web server
([docs/workflow.md](../../docs/workflow.md#the-prototype-and-the-company-copy)). Everything is designed so the
copy needs configuration and data, not code changes.

### Data stages

Plant data is built in two stages
([docs/sources.md](../../docs/sources.md#data-stages)):

- **Prototype (now).** Plants are fixtures for developing and testing the
  site, marked `meta.fixture: true`. Accuracy isn't required: values may
  come from any public source a session can read and may be approximate,
  as long as each cites the page it came from and nothing is copied.
- **Production (later).** The dataset the company copy serves: P5 in full,
  USDA PLANTS names and families, every source's terms read. Building it
  is a later stage, outside the v1 milestones
  ([sources.md](sources.md#production-dataset)).

### v1 runs on fixtures

v1 is built, tested, and finished on fixture data only:

- **Plants**: the prototype fixture set in `content/plant/` and the test
  fixture library in `tests/fixtures/library/`.
- **Projects and palettes**: fictional ones, marked `meta.fixture: true`
  with the proprietary fields blank, in both libraries; both are built
  ([docs/sources.md](../../docs/sources.md#fixture-projects)).

Real project data, including filling the library from real projects' plant
lists ([sources.md](sources.md#import-workflow)), is deferred to a later
version, with the production dataset. No v1 milestone waits on it, and
every v1 "Done when" is met with fixtures.

## Open questions

Collected from the carried-forward files; no part with an open question is
built.

1. The PDF plant-list import workflow; only the plant list attachment on a
   submission depends on it. ([sources.md](sources.md#open-questions))
2. Image sourcing. ([sources.md](sources.md#open-questions))
3. Hardiness zone data terms. ([data-model.md](data-model.md#open-questions))
4. At handover: how the browser writes to the server folder, and where the
   routine runs. ([submissions.md](submissions.md#open-questions))

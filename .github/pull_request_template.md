<!-- Dev lane: everything but content, which a dev PR touches only as a migration. Branch dev/<short-description>, admin/<short-description> for maintenance, or a session's claude/ or ccr- branch. Title: `<area>: <summary> (#<issue>)`. Standard: docs/workflow.md, Pull requests, issues, and labels. -->

## What changes

## Issues

<!-- One per line: `Closes #<n>` for each issue this finishes, `Refs #<tracking>` for its milestone. A milestone-closing PR also closes the tracking issue. Or "none". -->

## Spec

<!-- The stage-spec part this builds (spec/v1.0.0/, spec/v1/), and confirmation it was deleted from the spec and described in docs/. Or "none". -->

## Decisions

<!-- Anything decided here, added as a row in docs/decisions.md. Or "none". -->

## Checks

- [ ] `npm run lane` passes, and the PR carries its labels (plus `milestone` if it closes a milestone)
- [ ] `npm run validate` and `npm run build` pass
- [ ] `npm run check` and `npm test` pass
- [ ] `npm run a11y` and `npm run e2e` pass (milestone-closing PRs)

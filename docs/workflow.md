# Workflow

## Purpose

How changes reach `main`: every change is a pull request, CI enforces the
rules, and `main` is always complete (P1, P8, P11).

## Behavior

### Lanes

| | Content lane | Dev lane |
|---|---|---|
| Paths | `content/**`, `assets/images/**` | Everything else; content paths only as a migration |
| Branch | `content/<short-description>`; `content/sub-<id>` for a submission | `dev/<short-description>`, `admin/<short-description>` for maintenance such as dependency rounds, `dependabot/` |
| CI checks | `validate`, `build` | Those, then `check` and `test` |
| PR template | `.github/PULL_REQUEST_TEMPLATE/content.md` | `.github/PULL_REQUEST_TEMPLATE/dev.md` |

- A content branch that changes any other path fails.
- A dev PR that touches content paths is a migration and gets the
  `migration` label.
- A dev PR that changes only Markdown outside `content/` runs `check`
  alone.
- `claude/` and `ccr-` branches, as cloud sessions name them, take their
  lane from their paths: content-only changes are the content lane, anything else
  the dev lane.
- `spike/` branches can't merge. Never push to `main`, never rewrite pushed
  history; PRs are squash-merged with their title
  ([Pull requests, issues, and labels](#pull-requests-issues-and-labels)).

`npm run lane` runs the check locally against `origin/main`.

### CI

- **`validate.yml`** on every PR: the lane check, then the lane's checks
  (`validate` with the attribution staleness check, `build`, a job summary
  of changed entries with their key facts, `check`, `test`). A PR labelled
  `milestone` also runs `a11y` and `e2e`.
- **`deploy.yml`** on merge to `main`: cut the basemap extract (weekly,
  cached; a failed cut is a warning, D42), build, check the built site's links,
  and keep `site/dist` as the `site` artifact for 30 days. A second job
  publishes the library's own build (`npm run build`, from `content/`) to
  GitHub Pages at `/plant-library/`, so the draft can be viewed; its
  prototype plants are fixtures, so every page carries the banner (D28). Pages must
  be on, with "GitHub Actions" as its source (Settings → Pages).
- **`labeler.yml`** labels every PR by path: its lane, its areas,
  `documentation`, and `migration`
  ([Labels](#labels)).
- **Dependabot** proposes npm and Actions updates weekly.

Branch protection is a repository setting, checked by hand (Testing
backlog).

### Before a push

Content: `npm run validate`, `npm run build`. Dev: those, then
`npm run check` and `npm test`; a milestone-closing PR also
`npm run a11y` and `npm run e2e`. The session-start hook runs `npm ci` in
a fresh checkout.

### Pull requests, issues, and labels

Every change, by a person or a session, reaches `main` the same way.

**Issues.** A stage spec is decomposed before it is built (AGENTS.md):
one tracking issue per milestone and one sub-issue per PR.

| Issue | Title | Labels | Body |
|---|---|---|---|
| Tracking | `<milestone id> <name>` (`A1 Atlas shell & coupled model`) | `tracking` | The spec sections, scope, *Done when*, and an ordered checklist of its sub-issues (`- [ ] #97`) |
| Sub-issue | `<milestone id>: <scope>`, the pilot `<milestone id> pilot: <scope>` | `dev` | `Part of #<tracking>`, the spec sections it builds, and whether it closes the milestone |
| Bug | What is wrong | `bug` (the template adds it) | What happened, what should have, where |
| Brief | The idea | `brief` | Input to a future spec |

**Opening a PR.** One PR per sub-issue (or bug, or content change), from
its lane's branch (a session's assigned `claude/` or `ccr-` branch counts).

1. Run the checks for the lane ([Before a push](#before-a-push)) and
   `npm run lane`, which prints the labels the PR will carry.
2. Push the branch and open the PR against `main`:
   - **Title:** `<area>: <summary> (#<issue>)`, lowercase area, the
     summary in the present tense, and the issue it closes (several:
     `(#82, #83)`; none: no parenthesis). The area names the part of the
     product (`atlas`, `analysis`, `contributions`, `map`, `site`), or
     `content`, `spec`, `docs`, `ci`, `deps`, `review`. The title becomes
     the squash commit's subject.
   - **Body:** the lane's template (`.github/PULL_REQUEST_TEMPLATE/dev.md`
     or `content.md`), every heading filled in, *none* where nothing
     applies.
   - **Issue links** under *Issues*, one per line: `Closes #<n>` for each
     issue the PR finishes, and `Refs #<tracking>` for its milestone. The
     milestone-closing PR closes its tracking issue too (`Closes #96`).
     GitHub closes the issues when the PR is squash-merged into `main`.
3. Label it ([Labels](#labels)): the labeler adds the lane and area labels
   on opening; the author adds `milestone` to a milestone-closing PR, and
   any of `npm run lane`'s labels the labeler missed.
4. Tick the sub-issue in the tracking issue's checklist once the PR
   merges.

From the GitHub CLI, `gh pr create --base main --head <branch> --title
"…" --body-file pr.md --label milestone`. Cloud sessions, where `gh pr`
is refused, use the REST API:

```sh
gh api repos/{owner}/{repo}/pulls -f base=main -f head=<branch> \
  -f title='<area>: <summary> (#<n>)' -F body=@pr.md
gh api repos/{owner}/{repo}/issues/<pr number>/labels -f 'labels[]=milestone'
```

A session ends its PR body and commits with the attribution its
environment gives.

### Labels

| Label | On | Set by |
|---|---|---|
| `dev`, `content` | Every PR: its lane (`content` when every file is under `content/` or `assets/images/`) | Labeler, and `npm run lane` |
| `ui`, `data`, `map`, `ci` | PRs touching `site/`; `schemas/`, `config/`, `lib/`; `geo/` or a map file under `site/src/`; `.github/` | Labeler |
| `documentation` | PRs changing only Markdown outside `content/` | Labeler |
| `migration` | Dev PRs that touch content paths | Labeler |
| `milestone` | The PR that closes a milestone; CI then runs `a11y` and `e2e` | Author |
| `dependencies`, `javascript`, `github_actions` | Dependabot PRs | Dependabot |
| `tracking` | Milestone tracking issues | Author |
| `dev` | Sub-issues: a build step in a milestone | Author |
| `bug`, `brief`, `accessibility` | Issues of that kind (`accessibility` also on a PR fixing a barrier) | Author or template |
| `duplicate`, `invalid`, `wontfix`, `question` | Issues closed or held for that reason | Maintainer |

No other labels are used; a new one is a row here first.

### The prototype and the company copy

This repo is a personal MIT-licensed prototype with no real project data.
`config/site.json` has `fixturesOnly: true`, and validation then fails any
entry of a type with `fixtureRules` (projects and palettes, once built) that
isn't a fixture or fills a proprietary field.

When the prototype is ready it is copied, and the copy's ownership passes to
the company, which turns `fixturesOnly` off, takes real data, and serves the
build from an internal web server. Nothing flows back. Before commercial
use, the copy works through its handover checklist:

- remove the fixture projects and palettes;
- clear or replace everything `npm run coverage` lists as non-commercial;
- set `base` (`/plant-library/` here, for GitHub Pages) and
  `basemap.maxZoom` in `config/site.json` for the internal server;
- remove the Pages job from `deploy.yml`;
- decide the copy's own license notice.

The site depends on no particular host; the server only needs to honor HTTP
range requests (for the basemap). `npm run preview` serves `site/dist` the
same way.

## Where the rules live

`lib/lane.ts` (tested in `tests/lane.test.ts`), `.github/workflows/`,
`.github/labeler.yml`, `config/site.json`, and the fixtures-only block in
`lib/validate.ts`.

## Extending

A new path label is a row in [Labels](#labels), an entry in
`.github/labeler.yml`, and a line in `areaLabels()` in `lib/lane.ts`. A new required check is a step in `validate.yml` and an entry
in `checkLane()`.

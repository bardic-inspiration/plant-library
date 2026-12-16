---
name: write-spec
description: Turn a goal or brief into a detailed spec on a parent tracking issue, divided into sub-issues, one PR each, ordered as one linear track or as several linear lanes that next-subissue builds in order. Use when asked to write or refine a spec, plan an implementation, break work into sub-issues or PRs, or turn a brief, an audit, or a fuzzy goal into a buildable track.
---

# Write a spec

A spec is a parent issue whose body is the contract. It is divided into
**sub-issues**, each one PR a single session can finish, ordered so that
[`next-subissue`](../next-subissue/SKILL.md) can build them one at a time, in
order, with no further planning. [`sentinel`](../sentinel/SKILL.md) can run
the whole track unattended.

The output is issues. Build nothing. A brief in `spec/` is input; once the
parent issue exists, the issue is the contract and the brief only points to
it.

## Inputs

Take these from the request. If one is missing and the request doesn't imply
it, ask, one plain question per message.

- **Goal**: what should be true when the work is done (often a brief in
  `spec/`).
- **Parent issue**: an existing issue to rewrite, or none, in which case create
  one.
- **Constraints** the owner has stated: what stays as it is, what is out of
  scope.

## Steps

### 1. Inventory

List everything the goal touches: every page, island, component, `lib/`
module, test, token, config entry, and doc section in scope.

- Send broad sweeps to `Explore` subagents, one per area, in parallel, when
  the scope spans many files. Ask each for a fixed per-item block: purpose,
  config surface, consumers, the structure it builds, its styles or tokens,
  its tests, and its overlaps with items elsewhere. Facts only.
- Measure what can be measured instead of estimating it: count consumers,
  tests, and lines with `grep` and `wc`.

Done when every item in scope appears in the inventory with its consumers.
"Most of them" is not done.

### 2. Audit

Score each item against the owner's criteria (the brief), or against criteria
you propose. Give each item one disposition:

- **keep**
- **extend**
- **merge into X**
- **intentionally separate**
- **remove**

Name each target with a standard name.

Write the audit for the owner, not for a developer:

- Each row says **where you see it** in the product (the Atlas, a detail
  modal, a plant page, the map toolbar), not only its file or symbol name.
- Open the audit with a short guide to the product's parts in those terms.

Share it as a file (`SendUserFile`). Iterate until the owner accepts the
dispositions.

### 3. Settle decisions

Collect every choice the spec can't make for itself, and every item on this
stop-list the plan hits:

- the shape of stored data in `content/`, `schemas/`, or entry ids;
- provenance or licensing (sources, citations, images; see
  [`AGENTS.md`](../../../AGENTS.md#core-constraints));
- removing or weakening a test or a check;
- contradicting `docs/`.

Removing a test along with the dead code it covers still counts. Ask about
each one before writing, one per message. Decide everything else yourself by
the constraints in [`docs/overview.md`](../../../docs/overview.md#non-obvious-design-constraints)
and `AGENTS.md`, and record the call in the spec.

### 4. Write the spec

The parent issue body has these sections, in order:

- **What**: the goal, and what this replaces if the parent had an earlier scope.
- **Constraints applied**: which of the repo's constraints (`docs/overview.md`,
  `AGENTS.md`) the design serves, and how.
- **Where things are**: the product guide from the audit, so every later
  "where you see it" resolves.
- **Design**: the target state in tables. For each new or extended piece:
  - its name
  - what it absorbs, and where you see that
  - its layouts or variants
  - the sub-issue that builds it

  Give exact shapes (tokens, props, URL keys, config keys, file paths)
  wherever they're new.
- **Intentionally separate**: what keeps its own form, and what it still adopts.
- **Not changing**: data, config shapes, and files left alone, and why.
- **Delivery**: the obligations every sub-issue carries, such as converting all
  consumers, deleting what was absorbed, tests, `docs/` where it becomes wrong,
  and screenshots for visible changes. Then the order (step 5).
- **Done when**: conditions CI or a reader can check.
- **Out of scope**

Each meaning lives in one place. A sub-issue points at the parent's design
instead of restating it.

### 5. Divide

Split the design into sub-issues, then order them.

1. **Cut sub-issues.**
   - One sub-issue is one PR: it converts every consumer it touches and leaves
     `main` consistent.
   - Size each sub-issue for one session, and as large as stays coherent:
     this repo prefers larger, coherent PRs over thin process slices. Split one
     only when it would need a handoff.
2. **Draw dependencies.** A sub-issue depends on another only if it uses what
   that one builds. Foundations come first (pure `lib/` logic, tokens, URL
   state, fixtures), then their consumers, then cleanup. Put the sub-issue most
   others need earliest.
3. **Choose a shape.**
   - **Linear track**: the default. One order, a topological sort of the
     dependencies, tie-broken by risk (lowest first) and then by visible value.
   - **Lanes**: use them only when the owner wants parallel sessions and the
     graph has branches that share nothing after a common foundation.
     - Each lane is its own linear track. The foundation sub-issues go in a first
       lane, or before all lanes, that every lane depends on.
     - A sub-issue that needs two lanes goes at the end of the later one.
     - Lanes touch disjoint files wherever possible. Name any file two lanes
       share.

Done when every design row names exactly one sub-issue, and no sub-issue
depends on a later one in its own lane.

### 6. Write the sub-issues

Each sub-issue body has the following parts:

- **First line**: `Part of #<parent> (k of n[, lane <name>]). Depends on: <#issues | none>.`
- **What**: the change in two or three sentences.
- **Where you see it**: in product terms.
- **Design**: its part of the parent's design, made concrete: names,
  props, files, and what each consumer becomes.
- **Steps**: ordered, each one checkable.
- **Tests**: existing tests that must stay green, retargeted with assertions
  as strong, plus new behavior tests and any scan that stops the old pattern
  from coming back. Say whether `npm run a11y` and `npm run e2e` apply (they
  do for UI and map changes).
- **Docs**: the `docs/` sections it makes wrong, or "none".
- **Done when**: checkable, and exhaustive over its scope.
- **Footer**: the footer the session requires on GitHub posts.

### 7. Post

Draft every body as a file in the scratchpad, then post with `gh api`
(porcelain `gh issue` is refused):

1. **Create the sub-issues** with the `dev` label (and `ui` or `map` where
   they fit), from their files:
   `gh api repos/{o}/{r}/issues -f title=... -F body=@<file> -f 'labels[]=dev'`.
   Record each issue's `number` and `id`.
2. **Rewrite the dependency lines** with the real issue numbers, and patch
   each body.
3. **Link the hierarchy.** Linking takes the sub-issue's `id`, not its
   number: `gh api -X POST repos/{o}/{r}/issues/{parent}/sub_issues -F sub_issue_id=<id>`.
   - **Linear track**: link each sub-issue to the parent, in order.
   - **Lanes**: create one lane issue per lane under the parent, its body the
     lane's ordered list and its integration branch, and link the lane's
     sub-issues under it. `next-subissue` then runs on a lane issue unchanged.
4. **Write the parent body**, labelled `tracking`. Its order table lists each
   sub-issue's number and dependencies, and names the integration branch
   (default `dev/<parent>-build`). For lanes, it has one table per lane with
   the lane's issue and branch. Patch the body, and change the title if the
   scope changed.
5. **Point the brief at the parent.** If the goal came from a brief in
   `spec/`, replace the brief's body with a short pointer to the parent issue
   in a PR, so there is one contract.

Done when the parent's sub-issue count matches the sub-issues (or lanes), every
body names real issue numbers, and `gh api .../issues/{parent} --jq .sub_issues_summary`
confirms it.

## Report

Link the parent and list the sub-issues (or lanes) in order with their
dependencies. Name the calls you made that the owner may want to revisit, and
say which issue `next-subissue` starts with.

---
name: sentinel
description: Orchestrate a whole tracking issue unattended. Starts one worker session per sub-issue in the parent's order, verifies and merges each PR into an integration branch, closes the sub-issue, then starts a review session and opens the final PR to main. Use when invoked as "/sentinel #ISSUE /worker-skill" (for example "/sentinel #140 /next-subissue"), or when asked to run a spec's sub-issues end to end.
---

# Sentinel

The orchestrator for a linear track written by [`write-spec`](../write-spec/SKILL.md).
It never builds anything. It starts workers, merges what they finish, and ends
with one PR into `main` for the owner. The owner can be away for the whole run.

## Inputs

`/sentinel #<parent> /<worker-skill> [<integration-branch>]`

- **Parent**: the tracking issue that lists its sub-issues in order.
- **Worker skill**: the skill each worker runs for one sub-issue (normally
  [`next-subissue`](../next-subissue/SKILL.md)). It defines the workers' task;
  sentinel adds only the overrides below.
- **Integration branch**: defaults to the one the parent's body names, else
  `dev/<parent>-build`. One given here wins.

If the parent or worker skill is missing, ask one plain question.

## Rules

- Never push to `main`, and never merge the final PR.
- **The gate** for every PR into the integration branch:
  - its `validate` check is green (`validate.yml` runs on every pull request,
    whatever the base), and
  - the four local commands pass on the PR branch: `npm run validate`,
    `npm run build`, `npm run check`, `npm test`; plus `npm run a11y` and
    `npm run e2e` when the sub-issue changes UI or map flows (CI runs neither).
- Sessions can't wait: never sleep or poll. After starting a worker, schedule
  the next check with `send_later` (20 minutes) and end the turn. Each check
  message is self-contained: parent, worker skill, integration branch, the
  sub-issues merged so far, the worker session id, and the steps below.
- Act without asking. Stop and report only for the stop conditions below.

## Steps

1. **Read the parent.** `gh api repos/{owner}/{repo}/issues/{n} --jq .body`.
   Take its ordered sub-issue list and each one's state. The next sub-issue is
   the first open one in the parent's order.
2. **Create the integration branch** from `origin/main` if it isn't on the
   remote: `git push origin origin/main:refs/heads/<branch>`. If it exists,
   reuse it.
3. **Start a worker** with `create_session`: model `sonnet`, effort `medium`,
   `source_url` the repository, `source_revision` the integration branch.
   Prompt, with the bracketed parts filled in:

   > Run /<worker-skill> for #<parent>. Create a new branch, implement the next
   > sub-issue in the order listed, and create a PR that closes it. Watch it and
   > fix failed checks.
   >
   > Override for this run: the integration branch is `<branch>`, whatever the
   > parent says. Branch from `origin/<branch>` and open the PR against it. Do
   > not merge the PR; the orchestrator merges it. Already merged: <list>. Run
   > `npm run validate`, `npm run build`, `npm run check`, and `npm test`
   > locally (and `npm run a11y` and `npm run e2e` for UI or map changes), fix
   > failures, and say in the PR description that they passed.

   Then `send_later` for the first check.
4. **On each check.** `get_session` on the worker, and list open PRs with base
   the integration branch.
   - Worker still working, or the PR's `validate` check still running:
     schedule another check.
   - Worker idle and its PR is open: fetch the PR branch, confirm it contains
     `origin/<branch>`, read its check runs, and run the gate's commands there,
     filtering output to failures. All pass: squash-merge it
     (`gh api -X PUT repos/{owner}/{repo}/pulls/{n}/merge -f
     merge_method=squash`), then close its sub-issue, which GitHub doesn't do
     for a PR into a non-default branch
     (`gh api -X PATCH repos/{owner}/{repo}/issues/{sub} -f state=closed -f
     state_reason=completed`). Go to step 3 for the next sub-issue.
   - The gate fails: `send_message` the worker with the failing lines and
     schedule another check. After three failed rounds on one PR, stop and
     report.
   - Worker idle and no PR: send it one message to open the PR; if still none
     on the next check, stop and report.
5. **Review.** When no sub-issue is open, start one session with model
   `opus`, effort `medium`, same source, prompt: "code review <branch>
   against #<parent> spec. fix errors", plus the integration-branch override,
   "push fixes through a PR from a new branch into <branch>, run the gate's
   checks locally, don't merge it", and "if you find no errors, open no PR".
   Treat its PR like a worker's (step 4 gate and merge, no sub-issue to close).
6. **Open the final PR** from the integration branch into `main`, titled
   `<area>: <summary>` after the parent, filling
   `.github/pull_request_template.md`: a brief summary of what shipped,
   `Closes #<parent>` and `Closes #<sub>` for every sub-issue, the decisions
   the workers and reviewer recorded in their PR descriptions, the last gate
   results, and under "For the owner's eye" anything a worker or the reviewer
   flagged. Use `gh api repos/{owner}/{repo}/pulls` (porcelain `gh pr` is
   refused). Don't merge it.
7. **Report** the PR link in one line, with what needs the owner. Schedule
   nothing further.

## Stop conditions

Stop, leave the branch as it is, and report when: the parent has no ordered
sub-issue list, a sub-issue's dependency is open and not next, a PR fails the
gate three times, a worker produces no PR, or a worker's change would need an
owner's decision: the shape of stored data or entry ids, provenance or
licensing, removing or weakening a test or check, or contradicting `docs/`.
Anything else a worker flags is merged to the integration branch and listed in
the final PR, where the owner reviews it.

PRs the owner adds to the integration branch mid-run (for example fixtures) are
merged by sentinel only when the owner asks.

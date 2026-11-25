# Handoff: 0014 — [quick] CI runs the tests and type check on every PR and keeps the log (lead → codex)

- **Date:** 2026-11-25
- **Type:** quick
- **Ledger:** 0014 · **Spec:** none · **Plan:** none
- **Branch:** orch/0014-ci · **Worktree:** created by T3
- **PR:** —
- **Base commit:** 4007b2b (your worktree starts from the docs commit made on top of it)
- **Port (if running a server):** none
- **Status:** open

## Goal
The repo has no CI. On 2026-11-25 one of 287 tests failed once on main and passed in the next 10 runs; the failing test's name was lost (ledger S26). Shaun accepted adding CI. Add a GitHub Actions workflow that runs the verify commands and keeps the test output.

## Files you own
- `.github/workflows/ci.yml`
- `README.md`: one sentence under "Install" saying CI runs the same two commands
- your handoff files for key 0014

## Acceptance criteria
1. Triggers: `pull_request` (including drafts) and `push` to `main`. One job on `ubuntu-latest`.
2. Steps: checkout; set up Bun with `oven-sh/setup-bun` pinned to a full commit SHA with the version in a comment, Bun version pinned to the one in `bun.lock`/`@types/bun` range actually used locally (state which); `bun install --frozen-lockfile`; `bun test` with output teed to a file; `bunx tsc --noEmit`. The job fails if either command fails.
3. The test log is uploaded as an artifact on every run, success or failure (`if: always()`), with `actions/upload-artifact` pinned to a commit SHA.
4. `permissions: contents: read` at workflow level. No secrets are used; the tests must not need `inf` or network access to Telegram or GitHub. If any test needs either, stop and report which.
5. `concurrency` cancels superseded runs on the same PR.
6. The workflow runs green on your own PR. Paste the run URL in the PR body. If pushing a workflow file is refused for lack of the `workflow` token scope, stop and report that in your return handoff.
7. Under 80 changed lines including handoffs.

## Verify with
```sh
bun install
bun test && bunx tsc --noEmit
```

## Known gotchas / decisions already made
- The repo is private, so Actions minutes are billed against the account's allowance. Keep the job to one runner and no matrix.
- GBrain: `projects/mybuddy`.

## Receiver ack

I’ll add one secret-free Linux CI job for draft and ready PRs and pushes to main, retain Bun test output, and verify the draft PR run. Scope is the workflow, one README sentence, and the 0014 handoffs. No open questions.

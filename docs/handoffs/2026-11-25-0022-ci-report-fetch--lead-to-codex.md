# Handoff: 0022 — [quick] `bun run ci --report` checks the remote itself and says how many tests failed (S28) (lead → codex)

- **Date:** 2026-11-25
- **Type:** quick
- **Ledger:** 0022 · **Spec:** docs/specs/0001-thread-supervisor.md · **Plan:** none
- **Branch:** orch/0022-ci-report-fetch · **Worktree:** created by T3
- **PR:** —
- **Base commit:** afd2ba6 (your worktree starts from the docs commit made on top of it)
- **Port (if running a server):** none
- **Status:** closed

## Goal
Review of PR #19 (https://github.com/pepperhorn/mybuddy/pull/19#pullrequestreview-6055082940): the "HEAD is on GitHub" check in `scripts/ci.ts` can wrongly refuse to report when the branch containing HEAD has not been fetched locally, and a failed run's status says only "tests failed".

## Files you own
- `scripts/ci.ts`, `tests/scripts/ci.test.ts`
- your handoff files for key 0022

## Acceptance criteria
1. The check that HEAD exists on GitHub asks GitHub for that commit (for example `gh api repos/{owner}/{repo}/commits/<sha>`), not the local remote-tracking refs. A network or auth failure refuses to report with a clear message and does not change the checks' exit code.
2. A failing run's status description includes the counts, for example "3 fail, 312 pass; tsc clean" or "315 pass; tsc failed", within GitHub's 140-character limit.
3. The status still reports only the commit that was checked out when the run started, and never `success` for a failing run.
4. Tests cover both changes with `gh` stubbed. Under 100 changed lines including handoffs.

## Verify with
```sh
bun install
bun run ci
```

## Known gotchas / decisions already made
- Never send or edit real Telegram messages; set `MYBUDDY_STATE_DIR` to a temp dir for manual runs.
- After pushing, run `bun run ci --report` so the PR shows the `local-ci` status.
- GBrain: `projects/mybuddy`.

## Receiver ack

I’ll verify the starting SHA directly with GitHub and include available test counts in failed statuses, without changing the check exit code or touching live state. I’ll cover reporting with stubbed `gh`, keep changes to the owned files, and open a draft PR. No open questions.

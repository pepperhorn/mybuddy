# Handoff: 0014 — [quick] Local CI: one command runs the checks, keeps the log, and reports to the PR (lead → codex), revised

- **Date:** 2026-11-25
- **Type:** quick
- **Ledger:** 0014 · **Spec:** none · **Plan:** none
- **Branch:** orch/0014-ci · **Worktree:** created by T3
- **PR:** —
- **Base commit:** 4007b2b; merge `origin/main` to pick up this revised brief
- **Port (if running a server):** none
- **Status:** open

## Goal
Shaun changed the brief on 2026-11-25: CI runs locally, not on GitHub Actions. **Do not add a workflow file. If you already added `.github/workflows/ci.yml`, remove it, and cancel any Actions run it started.**

Why CI at all: on 2026-11-25 one of 287 tests failed once on main and passed in the next 10 runs, and the failing test's name was lost (ledger S26). The PRs also show no checks, so "checks pass" is never visible on GitHub. Add one local command that runs the verify steps, always keeps the output, and can post the result to the commit on GitHub as a status.

## Files you own
- `scripts/ci.ts` (new) and a `ci` entry in `package.json` `scripts` (no new dependencies)
- `tests/scripts/ci.test.ts` (new)
- `.gitignore` (the log directory, if you put logs in the repo tree)
- `AGENTS.md`: only the verify command text in §6 "Definition of done" and nothing else. If you think more of AGENTS.md should change, say so in the return handoff; the lead edits it.
- `README.md`: the "Install" section
- your handoff files for key 0014

## Acceptance criteria
1. `bun run ci` runs `bun test` and then `bunx tsc --noEmit`, streams their output, and exits non-zero if either fails. Both always run, so a test failure does not hide a type error.
2. Every run writes the full combined output to a log file named with the UTC time and the short commit SHA, in a `ci-logs/` directory under the state directory (`MYBUDDY_STATE_DIR`, default `~/.local/state/mybuddy`), so logs survive worktree removal. Keep the newest 50 logs. Print the log path as the last line.
3. On a test failure the summary printed at the end names each failing test (file and test name), taken from the output, so an intermittent failure is identifiable from the log alone.
4. `bun run ci --report` also posts a commit status to GitHub for `HEAD` with context `local-ci` and state `success` or `failure` (`gh api repos/{owner}/{repo}/statuses/<sha>`, repo taken from `gh repo view`), with a short description such as "287 pass, tsc clean". It refuses to report, with a clear message and without failing the run, when the working tree has uncommitted changes or `HEAD` is not on the remote. A failure to post is reported and does not change the exit code of the checks.
5. No secrets, no `inf`, no network needed for the checks themselves. Tests cover the result parsing, log pruning, the refuse-to-report cases and the status payload, with `gh` and the child commands stubbed. The tests must not recurse into `bun run ci`.
6. README "Install" and AGENTS.md §6 name `bun run ci` as the verify command; `bun test && bunx tsc --noEmit` still works.
7. Run `bun run ci --report` on your own pushed branch and paste its last lines and the resulting PR check in the PR body. Under 250 changed lines including handoffs.

## Verify with
```sh
bun install
bun run ci
```

## Known gotchas / decisions already made
- Commit statuses need only the `repo` token scope, unlike workflow files.
- Never touch the real state file; a `ci-logs/` directory beside it is fine.
- GBrain: `projects/mybuddy`.

## Receiver ack

I’ll add one secret-free Linux CI job for draft and ready PRs and pushes to main, retain Bun test output, and verify the draft PR run. Scope is the workflow, one README sentence, and the 0014 handoffs. No open questions.

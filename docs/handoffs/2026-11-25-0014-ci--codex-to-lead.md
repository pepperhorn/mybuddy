# Handoff: 0014 — local CI (codex → lead)

- Date: 2026-11-25 · Type: return · Ledger: 0014
- Branch: `orch/0014-ci` · Worktree: `t3-7e746bd6-8ccfed2bfeaa3e5a`
- Base: `bf2e79c` (revised brief) · Implementation: `b9e00c1`
- PR: [#19](https://github.com/pepperhorn/mybuddy/pull/19) (draft). The PR body records the exact-head status.
- Brief: [revised dispatch](2026-11-25-0014-ci--lead-to-codex.md)

## Outcome
`bun run ci` runs both checks, streams and keeps their combined output, and names failing tests with their files. `--report` can post `local-ci` for the clean, published commit. There is no workflow or deployment change. The workflow draft was never committed or pushed.

## Scope
CI script and fixtures, package script, README Install, AGENTS §6 verification command, and 0014 handoffs only. No dependency, ledger, or supervisor changes.

## Verification
- `bun install && bun run ci` — 295 pass, 0 fail, tsc clean.
- Offline CI passed. The eight CI fixtures use stub commands, including `gh`.
- See the draft PR for the `bun run ci --report` output and GitHub readback.

## Decisions made
Logs live in `ci-logs/` under the existing state directory, separate from supervisor state. Keep 50. Report only when the worktree is clean both before and after checks and the tested HEAD is unchanged and verifiable on origin. A posting error does not change the checks' exit code.

## Open questions
None. Cross-model review remains with the lead. GBrain context: `projects/mybuddy`.

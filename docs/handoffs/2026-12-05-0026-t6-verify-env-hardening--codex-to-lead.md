# Handoff — 0026-t6 verifier environment hardening (codex → lead)

- Date: 2026-12-05
- Type: return
- Ledger: 0026-t6
- [Spec](../specs/0026-relay-trust.md), [plan](../plans/0026-relay-trust.md), [dispatch](2026-12-05-0026-t6-verify-env-hardening--lead-to-codex.md)
- Branch: orch/0026-t6-verify-env-hardening
- Worktree: /home/shaun/.t3/worktrees/mybuddy/t3-21a61333-65742c03470d2d8f
- PR: https://github.com/pepperhorn/mybuddy/pull/33
- Base commit: 4d5e878 (dispatch), on 2941282
- Original implementation commit: 264a94c
- Outcome: [relative HOME review finding](https://github.com/pepperhorn/mybuddy/pull/33#pullrequestreview-6200653646) fixed. Ready for cross-model re-review.

## Goal and scope

Use the home audit log regardless of the caller's Bun options or state-directory override. Changed only `bin/buddy-verify`, `tests/commands/verify.test.ts`, the README verification section and the two task handoffs. The CLI and supervisor state configuration are unchanged. T4 and T5 are out of scope.

## Decisions made

- The wrapper starts Bun with `env -i` and passes only `PATH` and `HOME`. This drops `BUN_OPTIONS`, every other `BUN_*` variable and `MYBUDDY_STATE_DIR`. It keeps `--no-env-file` and runs from the Mybuddy checkout.
- Reject non-absolute `HOME` before launching Bun. The wrapper exits 1 and writes an error to stderr. Tests cover `.` and `../x`, with no verifier output for either.
- Accepted residual risks: an explicit absolute `HOME` can select a different log. Keep that input for isolated tests. `PATH` can substitute tools and `LD_PRELOAD` can affect startup before the wrapper runs. Use the documented command with a trusted host environment and Mybuddy checkout.
- Tests use absolute temporary homes for legitimate verification. They check that the preload leaves no marker file and that relative and absolute state overrides cannot change the decision read from the home log.

## Verification

```text
bun install
sh -n bin/buddy-verify
bun run ci
380 pass
0 fail
Ran 380 tests across 16 files.
380 pass; tsc clean
```

CI logs went to a temporary state directory. The review fix removes caller-relative home resolution. The deslop pass rechecked the diff and reran verification.

## Context and follow-ups

GBrain: [default:projects/mybuddy] for project context. The dispatch and spec govern this task. No open questions. T5 can start once this PR merges.

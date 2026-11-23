# Handoff 0002 — Thread position edge cases (Codex to lead)

- **Date** 2026-11-24
- **Type** return
- **Ledger** 0002
- **Spec** [0001 Thread Supervisor](../specs/0001-thread-supervisor.md#sweep)
- **Dispatch** [0002 lead to Codex](2026-11-24-0002-thread-position-edges--lead-to-codex.md)
- **Branch** `orch/0002-thread-position-edges`
- **Worktree** `/home/shaun/.t3/worktrees/mybuddy/t3-87276894-1968bb4533c4436e`
- **PR** [Branch PR lookup](https://github.com/pepperhorn/mybuddy/pulls?q=is%3Apr+head%3Aorch%2F0002-thread-position-edges)
- **Base** `ee39ea6` with dispatch at `e61e102`
- **Implementation** `9034377`
- **Status** ready for review

## Goal

Cover S10 and S11 so the sweep surfaces inconsistent positions and resumes a first disposition after an interruption, including when the first activity is at position zero.

## Scope

- **In** The read-only position check, checkpoint representation and legacy read compatibility, reconciliation position fallbacks, sweep prompt, and the README position documentation.
- **Out** Gate decisions, Telegram handling, audit origins, and the separate S12 operator recovery behavior.
- **Owned files used** `prompts/sweep.md`, `src/commands/state.ts`, `src/gate/reconcile.ts`, `src/core/types.ts`, `src/core/state.ts` for the authorized position schema and normalization, `src/core/counter.ts` for the authorized default row, the position lines in `README.md`, the matching tests, and both 0002 handoffs.

## Acceptance

- [x] A missing or lower latest position returns `inconsistent`. The sweep uses a thread-scoped attention alert fingerprint based on the saved and reported positions and skips autonomous work. The fake sender received one alert per repeated fixture, and both positions stayed fixed.
- [x] A new row has no disposition checkpoint. An interrupted first sweep remains eligible to read from `afterPosition: -1` even after reconciliation. Marker collection starts after the reconciliation checkpoint, and the zero-position retry replays cleanly before committing its disposition.
- [x] A legacy zero with no reconciliation checkpoint reads as uncheckpointed. A zero saved after reconciliation counts as a completed checkpoint.
- [x] Confirmed the sweep's commands and flags against the command implementations. Tests exercise the position CLI, reconcile retry, and the alert arguments. The production diff preserves gate decisions, Telegram handling, and audit origins. State writes retain the existing lock.

## Verify with

```bash
bun install
bun test && bunx tsc --noEmit
git diff --check main...HEAD
git diff --stat main...HEAD
```

```text
bun install v1.4.4 (38afee6c8)
Checked 7 installs across 8 packages (no changes)

 240 pass
 0 fail
 1114 expect() calls
Ran 240 tests across 13 files. [6.48s]
```

TypeScript exited 0 with no output. The focused regressions produced 10 failures before implementation. The Telegram and GitHub action tests use fixtures.

## Decisions made

- Omit `lastPosition` from uncheckpointed rows. Normalize legacy zero with absent `reconciledPosition` on read so `state status`, reconciliation, and checkpointing agree. Read-only checks leave the file untouched.
- Classify missing latest activity as inconsistent even for an uncheckpointed thread. The sweep needs a concrete latest position to bound its read.
- Use the existing alert deduplication and reminder behavior.

## Known gotchas and GBrain

GBrain project page `projects/mybuddy` records the supervisor design and the distinction between completed code and live operation. The [PR #4 review](https://github.com/pepperhorn/mybuddy/pull/4#pullrequestreview-6009991899) explains S10 and S11 and the two independent checkpoints.

For the lead to record after merge, reconciliation progress and completed disposition remain independent even at position zero. A missing latest position is reported for operator attention.

## Open questions

None. The draft is ready for cross-model review.

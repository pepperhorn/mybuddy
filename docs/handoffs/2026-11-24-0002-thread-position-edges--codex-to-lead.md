# Handoff 0002 — Thread position edge cases (Codex to lead)

- **Date** 2026-11-24
- **Type** return
- **Ledger** 0002
- **Spec** [0001 Thread Supervisor](../specs/0001-thread-supervisor.md#sweep)
- **Dispatch** [0002 lead to Codex](2026-11-24-0002-thread-position-edges--lead-to-codex.md)
- **Branch** `orch/0002-thread-position-edges`
- **Worktree** `/home/shaun/.t3/worktrees/mybuddy/t3-87276894-1968bb4533c4436e`
- **PR** [Draft PR #5](https://github.com/pepperhorn/mybuddy/pull/5)
- **Review addressed** [Round one](https://github.com/pepperhorn/mybuddy/pull/5#pullrequestreview-6030578577)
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

- [x] A latest position below either checkpoint returns `inconsistent`. Regression tests cover both a reconciliation-only row (latest 3, reconciled 5) and a partially handled row (latest 6, handled 4, reconciled 9), with byte-identical state files after the check. A latest position equal to the reconciled position is `changed` when the handled position is lower.
- [x] The sweep uses the positions returned by `check-position` and one stable fingerprint per thread. A fake sender confirmed one alert and one reminder while the reported position changed. Both checkpoints stayed fixed.
- [x] Missing activity with no saved row returns `empty` and the sweep skips the thread. Missing activity with a saved row returns `inconsistent`, including rows with only an auto counter.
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

 244 pass
 0 fail
 1140 expect() calls
Ran 244 tests across 13 files. [7.02s]
```

TypeScript exited 0 with no output. The focused review regressions produced 11 failures on the previous implementation. The Telegram and GitHub action tests use fixtures.

## Decisions made

- Omit `lastPosition` from uncheckpointed rows. Normalize legacy zero with absent `reconciledPosition` on read so `state status`, reconciliation, and checkpointing agree. Read-only checks leave the file untouched.
- Compare the latest position with the higher of the two saved checkpoints before checking whether the disposition is new, changed, or unchanged. Return both checkpoints with `null` for absent values.
- Distinguish empty threads by row presence. A row with only an auto counter still represents an existing thread.
- Use the literal `position-inconsistent` fingerprint. The existing notifier scopes it by thread and handles the single reminder.

## Known gotchas and GBrain

GBrain project page `projects/mybuddy` records the supervisor design and the distinction between completed code and live operation. The [PR #4 review](https://github.com/pepperhorn/mybuddy/pull/4#pullrequestreview-6009991899) explains S10 and S11 and the two independent checkpoints.

For the lead to record after merge, reconciliation progress and completed disposition remain independent even at position zero. A regression below either checkpoint or a missing latest position on a saved thread is reported for operator attention.

## Open questions

None. The draft is ready for cross-model review.

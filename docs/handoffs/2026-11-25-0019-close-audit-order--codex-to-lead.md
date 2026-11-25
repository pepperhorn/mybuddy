# Handoff: 0019 — Audit alert closures before Telegram edits (codex → lead)

- **Date:** 2026-11-25 · **Type:** return · **Ledger:** 0019 · **Status:** ready for review
- **Brief:** [0019 dispatch](2026-11-25-0019-close-audit-order--lead-to-codex.md) · **Spec:** [Alert handling](../specs/0001-thread-supervisor.md#alerts-handled-outside-telegram-decided-2026-11-25) · **Plan:** none
- **Branch:** `orch/0019-close-audit-order` · **Worktree:** `/home/shaun/.t3/worktrees/mybuddy/t3-8fa5c61d-2e7d98eb0f90aa34`
- **PR:** [Draft #22](https://github.com/pepperhorn/mybuddy/pull/22) · **Base:** `2aa9670` · **Implementation:** `f6f8edd`

## Scope and outcome

`alert close` appends the closure under the state lock before committing the resolved state or calling Telegram. The digest reports edited, not edited, or edit status unknown, with one row per closure. It still reads both legacy audit formats.

Only the two command files, their tests in `tests/telegram/telegram.test.ts`, and the 0019 handoffs changed. No live state, Telegram, policy, or gate changes.

## Verification

`MYBUDDY_STATE_DIR=<temp-dir>` exported for `bun install && bun run ci` and `bun run ci --report`. Before the fix, exiting at the edit left resolved state but no digest row. Regression tests cover that exit, a digest sent before the result arrives, stale audit rows left by an aborted commit, audit failure before the edit, and legacy reads.

```text
314 pass
0 fail
$ bunx tsc --noEmit
314 pass, tsc clean
```

## Decisions and follow-ups

The committed state stores the audit row ID. This lets the digest ignore an orphaned row if the state write never finished, even when a retry closes the same alert for the same reason. The edit result points to that row and is never a new digest item.

No open questions. Next step is cross-model review. GBrain context checked: `projects/mybuddy`.

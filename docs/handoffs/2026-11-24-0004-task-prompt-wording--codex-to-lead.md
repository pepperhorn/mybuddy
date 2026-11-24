# Handoff: 0004 — Task prompt wording and main-checkout check (codex → lead)

- **Date:** 2026-11-24 · **Type:** return
- **Ledger:** 0004 · **Spec:** [0001](../specs/0001-thread-supervisor.md) · **Plan:** none (quick item)
- **Branch:** `orch/0004-task-prompt-wording` · **Worktree:** `/home/shaun/.t3/worktrees/mybuddy/t3-ea0e40f8-4d42b09043dc536a`
- **Base:** `931ae4b` · **Port:** none · **Status:** ready for re-review · **PR:** [#7](https://github.com/pepperhorn/mybuddy/pull/7)

## Scope and outcome

Completed the [dispatch handoff](2026-11-24-0004-task-prompt-wording--lead-to-codex.md) and [PR review findings](https://github.com/pepperhorn/mybuddy/pull/7#pullrequestreview-6033760299). Owned files are README.md, both prompts, their text tests, and both handoffs. Source, scripts, and live task settings are out of scope.

- The README tells the inbound task to follow its prompt and restrict access when using the optional filter.
- Both prompts put the data rule first and require the Git root, first worktree path, and task-prompt path to match. Recovery rechecks the named path and re-reads the prompt. A missing path stops before `buddy`; a failed check permits one urgent notification attempt only from the named path.
- The tests locate the guard by stable text markers and enforce its position after the data rule.

## Verification

```text
bun install: 7 packages installed
bun test: 247 pass, 0 fail, 1168 expect() calls across 13 files
bunx tsc --noEmit: exit 0
```

The local Git comparison accepted the named main checkout and rejected the linked worktree, unrelated repository, non-repository directory, and missing path. GBrain context: `[default:projects/mybuddy]`. No open questions.

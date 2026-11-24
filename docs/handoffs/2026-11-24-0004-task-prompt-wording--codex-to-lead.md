# Handoff: 0004 — Task prompt wording and main-checkout check (codex → lead)

- **Date:** 2026-11-24
- **Type:** return
- **Ledger:** 0004 · **Spec:** [0001](../specs/0001-thread-supervisor.md) · **Plan:** none (quick item)
- **Branch:** `orch/0004-task-prompt-wording` · **Worktree:** `/home/shaun/.t3/worktrees/mybuddy/t3-ea0e40f8-4d42b09043dc536a`
- **Base commit:** `931ae4b` (dispatch docs at `b7fe477`)
- **Port:** none
- **Status:** open for review

## Goal and scope

Address PR #6 follow-ups S13 and S14 in the [dispatch handoff](2026-11-24-0004-task-prompt-wording--lead-to-codex.md). Owned files are README.md, the sweep and inbound prompts, their text tests, and the two handoff files. Source, scripts, and live task settings are out of scope.

## Acceptance criteria

- [x] Inbound setup explicitly says to follow its prompt and restrict task access when the optional header filter is stored.
- [x] Both prompts start with the Git checkout check, redirect and re-read on recovery, and stop with one urgent notification attempt when confirmation fails.
- [x] Existing prompt safeguards are preserved and the diff is under 100 changed lines.

## Verification

```text
bun install: 7 packages installed
bun test: 247 pass, 0 fail, 1162 expect() calls across 13 files
bunx tsc --noEmit: exit 0
Git path comparison: linked worktree differs, main checkout matches after redirect
```

## Known gotchas / decisions made

- GBrain `[default:projects/mybuddy]` identifies the Mybuddy project checkout. Git supplies the checkout path at runtime.
- Porcelain output preserves the full worktree path. The fallback notification uses the configured Mybuddy command prefix and plain text. Report delivery failure in the task run and stop after one attempt.

## Return

- **Outcome:** done. Verification was local, including prompt text and Git path checks.
- **PR:** Draft against `main`, opened from the branch above after this handoff commit.
- **Commits:** `e372c0c` (receiver acknowledgement), `c3b93ed` (implementation).
- **Open questions and follow-ups:** None.

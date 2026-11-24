# Handoff: 0002 — [quick] Threads are never skipped at position edge cases (lead → codex)

- **Date:** 2026-11-24
- **Type:** quick
- **Ledger:** 0002 · **Spec:** docs/specs/0001-thread-supervisor.md ("Sweep") · **Plan:** none (quick item)
- **Branch:** orch/0002-thread-position-edges · **Worktree:** created by T3
- **PR:** —
- **Base commit:** ee39ea6 (your worktree starts from the docs commit made on top of it)
- **Port (if running a server):** none
- **Status:** closed

## Goal
Close two ways the sweep can silently skip a thread (ledger S10 and S11, from the review of PR #4, https://github.com/pepperhorn/mybuddy/pull/4#pullrequestreview-6009991899):

1. **S10.** `prompts/sweep.md` has no rule for a thread whose latest position is missing, or lower than the saved `lastPosition`. Such a thread is ignored. Required: the sweep treats either case as "state does not match the thread", takes no autonomous action in that thread, sends one alert (kind `attention`, fingerprint stable for the situation so it is not repeated) saying the thread's position is inconsistent, and does not move any position. Give the CLI what the prompt needs to decide this from data rather than judgment: `buddy state check-position <thread> <latest|none>` returning one of `{status: "new" | "unchanged" | "changed" | "inconsistent"}`, and have the prompt branch on it.
2. **S11.** A new thread row starts at `lastPosition: 0`, which reads as a checkpoint, so after an interrupted first sweep the thread's first item can be missed. Required: a thread with no checkpoint is represented as having none (absent or `null`, not `0`), `check-position` reports it as `new`, the first sweep reads it from the start (`afterPosition = -1`), and `reconcile` and `set-position` keep working for a thread with no checkpoint. Existing state files with `lastPosition: 0` and no reconciled position are read as "no checkpoint".

## Files you own
`prompts/sweep.md`, `src/commands/state.ts`, `src/commands/reconcile.ts`, `src/gate/reconcile.ts`, `src/core/types.ts`, `src/core/state.ts` (only if the default for a new thread row lives there), `README.md` (only the lines describing positions), the matching test files, and your own handoff files for key `0002`.

## Acceptance criteria
- [ ] Both behaviours above, each with tests that fail before the change: latest position missing; latest lower than `lastPosition`; brand-new thread; first sweep interrupted after reconcile and before `set-position`, then resumed without missing the first item and without a false reuse pause; an old state file with `lastPosition: 0`.
- [ ] `prompts/sweep.md` uses `check-position` and every command and flag in it exists in `src/commands/*.ts`.
- [ ] No change to gate decisions, Telegram handling or audit origins. No new dependencies. No nested `withState`.

## Verify with
```bash
bun install
bun test && bunx tsc --noEmit
```

## Receiver ack

I will add a CLI position check so the sweep alerts once per inconsistent position and leaves the thread and its positions alone. New and legacy uncheckpointed rows will read from the start, including when the first sweep stopped after reconciliation. I will cover the edge cases with local tests, keep gate decisions, Telegram handling and audit origins intact, and use the authorized one-line default-row change in `src/core/counter.ts`. No open questions.

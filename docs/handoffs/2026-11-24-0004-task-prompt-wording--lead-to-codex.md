# Handoff: 0004 — [quick] Task prompt wording and main-checkout check (lead → codex)

- **Date:** 2026-11-24
- **Type:** quick
- **Ledger:** 0004 · **Spec:** docs/specs/0001-thread-supervisor.md ("Sweep", "Inbound") · **Plan:** none (quick item)
- **Branch:** orch/0004-task-prompt-wording · **Worktree:** created by T3
- **PR:** —
- **Base commit:** 931ae4b (your worktree starts from the docs commit made on top of it)
- **Port (if running a server):** none
- **Status:** closed

## Goal
Apply the two follow-ups from the review of PR #6 (https://github.com/pepperhorn/mybuddy/pull/6#pullrequestreview-6032324729), ledger S13 and S14.

## Files you own
- `README.md`
- `prompts/sweep.md`
- `prompts/inbound.md`
- tests under `tests/` that check prompt or README text

## Acceptance criteria
1. **S13.** The inbound task prompt in `README.md` setup step 3 says "Read and follow prompts/inbound.md." after its first sentence, matching the sweep prompt. Beside the optional header filter, README again says to restrict access to the task because the task definition stores the filter value.
2. **S14.** `prompts/sweep.md` and `prompts/inbound.md` each start with a check: before any other step, confirm the working directory used for commands is the main Mybuddy checkout and not a T3 worktree (`git rev-parse --show-toplevel` equals the first path listed by `git worktree list`). If it is not, switch to the main checkout path and re-read the prompt from there. If that cannot be confirmed, stop and send one urgent alert with `buddy notify --text`. Do not hardcode a machine-specific path in the prompts.
3. No existing safety rule in either prompt is weakened or removed. No change under `src/` or `scripts/`.
4. Keep the change small: aim for under 100 changed lines in total, including your handoff.

## Verify with
```sh
bun install
bun test && bunx tsc --noEmit
```

## Receiver ack
I’ll align the inbound setup wording with sweep, restore the access restriction beside the optional header filter, and add the main-checkout check as the first step of both prompts. If the check fails after trying the main checkout, the task will send one urgent plain-text alert and stop. I’ll preserve the existing prompt safeguards and verify with `bun install`, `bun test`, and `bunx tsc --noEmit`. No open questions.

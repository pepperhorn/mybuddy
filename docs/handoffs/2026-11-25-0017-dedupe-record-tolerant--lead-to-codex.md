# Handoff: 0017 — [quick] A damaged urgent-dedupe record no longer stops the state file loading (S27) (lead → codex)

- **Date:** 2026-11-25
- **Type:** quick
- **Ledger:** 0017 · **Spec:** docs/specs/0001-thread-supervisor.md · **Plan:** none
- **Branch:** orch/0017-dedupe-record-tolerant · **Worktree:** created by T3
- **PR:** —
- **Base commit:** a1aa14e (your worktree starts from the docs commit made on top of it)
- **Port (if running a server):** none
- **Status:** closed

## Goal
Review of PR #18 (https://github.com/pepperhorn/mybuddy/pull/18#pullrequestreview-6055003629): the urgent de-duplication record added in item 0016 is validated strictly (`src/core/state.ts:50`). If it is ever malformed, for example by a hand edit, the whole state file fails to load and every gate stops, although the record is only a convenience.

## Files you own
- `src/core/state.ts` (the dedupe record's parsing only), `src/commands/notify.ts` (the `--text` suppressed output only)
- the state and notify tests
- your handoff files for key 0017

## Acceptance criteria
1. A state file whose urgent-dedupe record is missing, the wrong type, or has malformed entries loads successfully; the bad record (or bad entries) is dropped and everything else in the file is kept exactly. No other field becomes more lenient.
2. The dropped record is rewritten clean on the next state write. Nothing is logged that contains message text.
3. The `suppressed: true` output of `buddy notify --text` includes the running repeat count.
4. Tests for each case. Under 100 changed lines including handoffs.

## Verify with
```sh
bun install
bun run ci
```

## Known gotchas / decisions already made
- Never send or edit real Telegram messages; set `MYBUDDY_STATE_DIR` to a temp dir for manual runs.
- After pushing, run `bun run ci --report` so the PR shows the `local-ci` status.
- GBrain: `projects/mybuddy`.

## Receiver ack
I'll drop malformed urgent-dedupe data without relaxing other state validation, report the updated repeat count, and test cleanup with temporary state and fake sends. No open questions.

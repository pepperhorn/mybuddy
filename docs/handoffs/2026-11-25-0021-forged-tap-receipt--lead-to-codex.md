# Handoff: 0021 — [quick] A tap with a wrong code is told it was ignored, not "already handled" (S29) (lead → codex)

- **Date:** 2026-11-25
- **Type:** quick
- **Ledger:** 0021 · **Spec:** docs/specs/0001-thread-supervisor.md · **Plan:** none
- **Branch:** orch/0021-forged-tap-receipt · **Worktree:** created by T3
- **PR:** —
- **Base commit:** afd2ba6 (your worktree starts from the docs commit made on top of it)
- **Port (if running a server):** none
- **Status:** closed

## Goal
Review of PR #21 (https://github.com/pepperhorn/mybuddy/pull/21#pullrequestreview-6055374076): a button tap whose alert code does not verify is answered "Ignored" on the callback, but the visible receipt says "👍 Got it. #id was already handled." while the alert is still open. An existing test pins this. Make the receipt truthful.

## Files you own
- `src/commands/inbound.ts` (the receipt text selection only)
- `tests/inbound/**`
- your handoff files for key 0021

## Acceptance criteria
1. A tap that is refused because its code does not verify (or the message id does not match the alert) gets a receipt that says it was not accepted and what to do, for example "👍 Got it, but this button is no longer valid for #<id>. Reply to the alert message with y or n." The alert stays open; exit code, gate calls and final reply are unchanged.
2. The receipt must not reveal whether an alert id exists beyond what it reveals today, and must never contain the alert code. Receipts for acting taps, "answer in words", and genuinely resolved, held, snoozed or unknown alerts are unchanged.
3. No change to proof, gates, or what a tap does. Update the pinned test and add the cases. Under 80 changed lines including handoffs.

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

Ack: I will correct the visible receipt for refused taps within the owned files, without changing proof, gates, state transitions or final replies. Tests will use fake dependencies and isolated state. No open questions.

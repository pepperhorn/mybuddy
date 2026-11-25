# Handoff: 0018 — [quick] A tap that needs an answer in words gets an accurate receipt (S20) (lead → codex)

- **Date:** 2026-11-25
- **Type:** quick
- **Ledger:** 0018 · **Spec:** docs/specs/0001-thread-supervisor.md · **Plan:** none
- **Branch:** orch/0018-tap-receipt-wording · **Worktree:** created by T3
- **PR:** —
- **Base commit:** a1aa14e (your worktree starts from the docs commit made on top of it)
- **Port (if running a server):** none
- **Status:** closed

## Goal
Review of PR #14 (https://github.com/pepperhorn/mybuddy/pull/14#pullrequestreview-6048190087): when a button tap ends with "reply with the answer in words" (a question alert with no saved answer, or an attention alert with no recommendation), the receipt says "👍 Got it. #id was already handled." (`src/commands/inbound.ts:66-69`), but the alert stays open and the final reply then asks for text. The receipt is wrong.

## Files you own
- `src/commands/inbound.ts` (the receipt text selection only)
- `tests/inbound/**`
- your handoff files for key 0018

## Acceptance criteria
1. For a tap whose outcome is "answer in words", the receipt is "👍 Got it. #<id> needs your answer in words." (or equivalent plain wording). The alert stays open and the final reply is unchanged.
2. Receipts for acting taps and for genuinely resolved, held, snoozed or unknown alerts are unchanged. No change to proof, gates, what a tap does, or when the receipt is sent.
3. No alert code in any receipt. Tests cover the new case and one unchanged case of each kind. Under 80 changed lines including handoffs.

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

I’ll update only the receipt for taps that ask for an answer in words and pin the unchanged receipts in fixture tests. The alert, final reply, proof, gates, and callback order stay as they are. No open questions.

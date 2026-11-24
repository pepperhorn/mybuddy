# Handoff: 0011 — [quick] A button tap gets a visible 👍 receipt (lead → codex)

- **Date:** 2026-11-25
- **Type:** quick
- **Ledger:** 0011 · **Spec:** docs/specs/0001-thread-supervisor.md ("Inbound" → "One-tap buttons") · **Plan:** none
- **Branch:** orch/0011-tap-receipt · **Worktree:** created by T3
- **PR:** —
- **Base commit:** b041ece (your worktree starts from the docs commit made on top of it)
- **Port (if running a server):** none
- **Status:** closed

## Goal
Shaun tapped the new buttons (item 0010) and saw them glow with no result. Each tap starts an agent run, so `buddy inbound` answers the callback query tens of seconds later, by which time Telegram's client has stopped showing the button as busy and the small callback toast is easy to miss or expired. He asked for a thumbs-up reply to the button press to acknowledge receipt.

Make `buddy inbound` send a visible receipt for every owner button tap, as a Telegram message that replies to the tapped alert message (`sendMessage` with `replyTo` the callback's `message.message_id`, see `src/telegram/client.ts`), sent right after the callback is acknowledged in `run` (`src/commands/inbound.ts:263`) and before the gate work in `performDecision`, so it arrives before a slow merge.

## Files you own
- `src/commands/inbound.ts`
- `tests/inbound/**`
- `README.md`: the sentences about buttons in the "Telegram" section
- `prompts/inbound.md` and its prompt test only if step 4 would now be false or would double-send
- your handoff files for key 0011

Do not touch the gates, `src/core/**`, `src/telegram/**`, or `policy.yaml`. Stop and report if one must change.

## Acceptance criteria
1. A callback from the configured owner in the configured chat, on a message the update includes, gets exactly one receipt reply to that message, starting with 👍: "👍 Got it. Working on #<id>…" for an Approve or Decline that will act, and "👍 Got it. #<id> was already handled." (or without the id when no alert matches) for a stale, resolved, snoozed, held or unknown tap. The alert id may appear; the alert code never does.
2. The receipt is sent before `performDecision` runs. A failure to send it never fails, blocks or retries the action: note it in the output (for example `receipt: "failed"`) and carry on. Never exit 1 for that alone.
3. No receipt for a callback from a different user or chat, or one with no `message`, and none for ordinary message updates.
4. The final confirmation text (`reply`) and everything else about the action is unchanged, so the owner sees the receipt first and the result after.
5. Under 150 changed lines including handoffs. Existing tests pass unmodified apart from callback tests that now also see the receipt send.

## Verify with
```sh
bun install
bun test && bunx tsc --noEmit
```

## Known gotchas / decisions already made
- The delay between the tap and the receipt is the agent run's start-up time; this item does not try to remove it.
- GBrain: `projects/mybuddy`.

## Receiver ack

I will send one best-effort 👍 reply to the tapped message after callback acknowledgment and before decision work, only for the configured owner and chat. Gates, final confirmations and live setup stay unchanged. No open questions.

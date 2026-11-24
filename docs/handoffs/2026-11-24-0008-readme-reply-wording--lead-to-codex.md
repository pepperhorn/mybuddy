# Handoff: 0008 — [quick] README describes the new Telegram reply behaviour (lead → codex)

- **Date:** 2026-11-24
- **Type:** quick
- **Ledger:** 0008 · **Spec:** docs/specs/0001-thread-supervisor.md ("Inbound") · **Plan:** none (quick item)
- **Branch:** orch/0008-readme-reply-wording · **Worktree:** created by T3
- **PR:** —
- **Base commit:** c8d08b3 (your worktree starts from the docs commit made on top of it)
- **Port (if running a server):** none
- **Status:** closed

## Goal
Item 0007 (PR #10, merged at c8d08b3) changed how `buddy inbound` treats replies: a plain message with no reply attached is told to reply to the alert message itself; a proven `y` on a thread attention alert sends its saved recommendation to the thread; `n` on such an alert dismisses it without a thread message. `README.md`'s "Telegram" section still describes the old behaviour. Bring it in line with the code in `src/commands/inbound.ts`.

## Files you own
- `README.md` ("Telegram" section only)
- your handoff files for key 0008

## Acceptance criteria
1. Replace the `y` and `n` rows of the table under "Telegram" with the two rows given under "Follow-ups" in `docs/handoffs/2026-11-24-0007-telegram-reply-wording--codex-to-lead.md`.
2. Replace "Use the original alert for an approval or a cap reset." with the sentence given in the same Follow-ups section.
3. Check the rest of the "Telegram" section against `src/commands/inbound.ts` and `src/telegram/parse.ts`. Correct any sentence the code contradicts (for example, whether a hand-typed `#id y` without a reply can approve anything). Report each correction in the return handoff. Change no code and no other README section.
4. Under 40 changed lines in total, including your handoff.

## Verify with
```sh
bun install
bun test && bunx tsc --noEmit
```

## Known gotchas / decisions already made
- Shaun's decisions of 2026-11-24 are recorded in `docs/handoffs/2026-11-24-0007-telegram-reply-wording--lead-to-codex.md`. Replies stay reply-only for approvals.
- GBrain: nothing specific used.

## Receiver ack

I’ll use the wording from the 0007 return handoff for the approval and denial rows and the proof reminder, then check the full Telegram section against inbound and parser behavior. My scope is that README section and the 0008 handoffs, under 40 changed lines total. No open questions.

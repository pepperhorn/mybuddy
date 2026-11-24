# Handoff for 0008 — Telegram README reply wording (Codex to lead)

- **Date** 2026-11-24 · **Type** return · **Outcome** done · **Status** ready for review
- **Context** [Dispatch](2026-11-24-0008-readme-reply-wording--lead-to-codex.md) · [Inbound spec](../specs/0001-thread-supervisor.md#inbound) · [0007 wording](2026-11-24-0007-telegram-reply-wording--codex-to-lead.md#follow-ups)
- **Branch** `orch/0008-readme-reply-wording` · **Worktree** `/home/shaun/.t3/worktrees/mybuddy/t3-3dd6912e-d63b4cd6365ed5b4`
- **Base** `7c8e455` · **Ack** `a7614e7` · **README** `9811771` · **PR** [Draft by head branch](https://github.com/pepperhorn/mybuddy/pulls?q=is%3Apr+head%3Aorch%2F0008-readme-reply-wording)

## Scope and acceptance

Only the [Telegram section](../../README.md#telegram) and the two 0008 handoffs changed. The complete diff is under 40 changed lines.

- Copied the 0007 approval and denial rows and proof reminder verbatim. A verified Y on a thread attention alert sends its saved recommendation. N dismisses that alert quietly.
- Added Telegram's swipe or long-press Reply instruction. Reserved the standalone ID example for denial and kept the batch approval example in a reply to the batch. The parser permits standalone IDs for relay, denial and snooze. Inbound requires proof for approval.
- Scoped the free-text row to non-command text tied to a thread alert. Slash commands take precedence and replies to status notices have no thread relay.

## Verification and context

- `bun install && bun test && bunx tsc --noEmit` exited 0. 258 tests passed across 13 files with 0 failures and 1,274 assertions. `git diff --check main...HEAD` passed. A read-only comparison verified all three verbatim replacements and that the README outside Telegram is byte-for-byte identical.
- GBrain's Mybuddy page (`default:projects/mybuddy`) describes the two-way Telegram relay. The referenced handoffs and current code supply the reply details. No open questions.

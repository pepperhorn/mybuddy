# Handoff 0001-t2 — Supervisor Telegram (Codex → lead)

- **Date:** 2026-11-22
- **Type:** return
- **Ledger:** 0001 · [Spec](../specs/0001-thread-supervisor.md) · [Plan, T2](../plans/0001-thread-supervisor.md#t2--telegram-send-alerts-digest-update-parsing) · [Dispatch](2026-11-22-0001-t2-telegram--lead-to-codex.md)
- **Branch:** `orch/0001-t2-telegram`
- **Worktree:** `/home/shaun/.t3/worktrees/mybuddy/t3-4bc8e3c4-dac07199efbfe32f`
- **PR:** [Draft PR #3](https://github.com/pepperhorn/mybuddy/pull/3)
- **Base commit:** `d13b955`, descended from `fa19e7a`
- **Port:** none
- **Status:** closed

## Goal

Deliver T2 Telegram notifications, quiet-hours delivery, dry-run digests and owner-only update parsing for the supervisor CLI.

## Context

The shared spec and plan define the CLI contract. GBrain page `default:projects/mybuddy` confirms the two-way Telegram design. The repo docs govern implementation details.

## Scope

- **In:** T2 delivery and parsing through the existing dynamic CLI dispatcher.
- **Out:** T3 gates and reconciliation, T4 inbound handling and scheduling, and live bot setup.
- **Files owned:** `src/telegram/**`, `src/commands/notify.ts`, `src/commands/digest.ts`, `tests/telegram/**`, and the two T2 handoffs.

## Acceptance criteria

- [x] AC3. Unchanged alerts are deduplicated, superseded alerts resolve, one reminder is sent after the configured delay, and only the approval-code hash persists.
- [x] AC9. The Bun suite and strict TypeScript check pass. Verification used synthetic Telegram settings and injected transport.
- [x] T2. Plain confirmations, urgent bypass, quiet-hours batching, digest progress, and typed replies and commands are covered. Malformed updates and updates from other users are rejected. Resolved and superseded replies yield `unknown`.

## Verify with

```bash
bun --no-env-file install --frozen-lockfile
bun test && bunx tsc --noEmit
git diff --check main...HEAD
git diff --stat main...HEAD
```

## Open questions

None for T2.

## Return

- **Outcome:** done
- **Commits:** `301584c` receiver acknowledgment, `de4c190` implementation, `53bd5da` initial return, `04eb9f0` first review fixes, and the second review fix in the commit containing this update.
- **Verification output:** 56 pass, 0 fail, 315 assertions across two files. TypeScript exited 0. The diff is limited to owned paths. Tests used mocked Telegram transport and synthetic chat settings.
- **Decisions made:**
  - Reply to a singleton alert with the response alone, or reply to a quiet-hours batch with the alert ID and response, for example `#a123 y`. Parsing checks the configured sender and chat. Quoted alerts require a bot sender and an exact match to a stored Telegram message ID. Typed IDs without a reply carry no approval code. The merge gate remains responsible for verifying the hash.
  - Held alerts receive a new approval code at delivery because the initial plaintext code was discarded. Reminders point to the original message to preserve its code. A flush with no held alerts can send one due reminder because the sweep skips unchanged threads.
  - Flushes and digests send at most one Telegram message per invocation. Held alerts that exceed Telegram's 4,096-character limit remain queued. Digests use short lines, count omitted entries in an `…and K more` footer, and advance through the full batch after successful delivery.
  - The client makes one request per delivery with a ten-second timeout. An ambiguous transport failure or process crash after Telegram accepts the message can still yield a duplicate on retry. Delivery state is committed before the audit append, so an audit append failure surfaces an error while preserving deduplication state.
- **Follow-ups:** T4 can read the persisted `title` field when listing alerts and use the current `parseUpdate` contract. Live bot setup remains with the lead after T4.
- **For GBrain:** Quiet-hours batching needs an explicit alert ID on replies. Unchanged-thread sweeps need a separate reminder path so deduplication does not suppress the one permitted reminder.

## PR #3 review fixes

The [changes-requested review](https://github.com/pepperhorn/mybuddy/pull/3#pullrequestreview-6009652425) was reproduced before the fix. The Telegram suite had 11 failures across the four findings.

1. Owner chat and bot reply provenance are checked. The tests cover a group with a colliding message ID, non-bot and malformed quotes, and an alert with no stored Telegram message ID.
2. Supported commands take precedence over alert replies and typed IDs. The tests cover all five command forms, including a reply with a mismatched message ID and the short example `#a41`.
3. Forwarded and via-bot messages yield `unknown` with neither an alert ID nor a code. The tests cover forwarding metadata by field presence and exercise both approvals and commands.
4. The digest includes as many short activity lines as fit and accounts for every omitted entry in the footer and cursor. A 30-entry fixture verifies a single digest followed by a clean run and delivery of a newly appended entry.

## PR #3 round 2 review fix

The [second review](https://github.com/pepperhorn/mybuddy/pull/3#pullrequestreview-6009694175) found that malformed or noncanonical slash commands could become alert relays. Slash input is now handled before alert parsing, including after an alert ID. Command matching trims and collapses whitespace, ignores case, and removes a Telegram `@botname` suffix from the command word. Unknown or malformed slash input yields `unknown` without an alert ID or approval code.

Seven regression cases failed before the fix. They cover plain input, a reply to an open alert, an alert ID prefix, and both reply and prefix together.

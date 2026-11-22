# Handoff 0001-t2 — Supervisor Telegram (Codex → lead)

- **Date:** 2026-11-22
- **Type:** return
- **Ledger:** 0001 · [Spec](../specs/0001-thread-supervisor.md) · [Plan, T2](../plans/0001-thread-supervisor.md#t2--telegram-send-alerts-digest-update-parsing) · [Dispatch](2026-11-22-0001-t2-telegram--lead-to-codex.md)
- **Branch:** `orch/0001-t2-telegram`
- **Worktree:** `/home/shaun/.t3/worktrees/mybuddy/t3-4bc8e3c4-dac07199efbfe32f`
- **PR:** Draft against `main`, opened after this handoff commit. [Find the draft by branch](https://github.com/pepperhorn/mybuddy/pulls?q=is%3Apr+head%3Aorch%2F0001-t2-telegram).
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
bun --no-env-file test && bun --no-env-file x tsc --noEmit
git diff --check main...HEAD
git diff --stat main...HEAD
```

## Open questions

None for T2.

## Return

- **Outcome:** done
- **Commits:** `301584c` receiver acknowledgment and `de4c190` implementation, followed by this handoff.
- **Verification output:** 39 pass, 0 fail, 248 assertions across two files. TypeScript exited 0. Installation used the committed lockfile. The diff is limited to owned paths.
- **Decisions made:**
  - Reply to a singleton alert with the response alone, or reply to a quiet-hours batch with the alert ID and response, for example `#a123 y`. Parsing requires the recorded Telegram message ID when one exists. Typed IDs without a reply carry no approval code. The merge gate remains responsible for verifying the hash.
  - Held alerts receive a new approval code at delivery because the initial plaintext code was discarded. Reminders point to the original message to preserve its code. A flush with no held alerts can send one due reminder because the sweep skips unchanged threads.
  - Flushes and digests send at most one Telegram message per invocation. Content beyond Telegram's 4,096-character limit remains queued for a later invocation. Display fields are bounded and flattened to preserve reply parsing.
  - The client makes one request per delivery with a ten-second timeout. An ambiguous transport failure or process crash after Telegram accepts the message can still yield a duplicate on retry. Delivery state is committed before the audit append, so an audit append failure surfaces an error while preserving deduplication state.
- **Follow-ups:** T4 can read the persisted `title` field when listing alerts and use the current `parseUpdate` contract. Live bot setup remains with the lead after T4.
- **For GBrain:** Quiet-hours batching needs an explicit alert ID on replies. Unchanged-thread sweeps need a separate reminder path so deduplication does not suppress the one permitted reminder.

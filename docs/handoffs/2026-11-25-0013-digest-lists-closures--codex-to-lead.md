# Handoff: 0013 — Digest sweep closures and close snoozed alerts (codex → lead)

- **Date:** 2026-11-25 · **Type:** return · **Ledger:** 0013 · **Outcome:** done
- **Spec:** [Alerts handled outside Telegram](../specs/0001-thread-supervisor.md#alerts-handled-outside-telegram-decided-2026-11-25) · **Plan:** [dispatch brief and receiver ack](2026-11-25-0013-digest-lists-closures--lead-to-codex.md)
- **Branch:** orch/0013-digest-lists-closures · **Worktree:** t3-c24b66df-5ff48738896053f3
- **Base:** 2d6e829 · **Ack:** c2cfd1e · **Implementation:** 0498ce4
- **PR:** [Draft #16](https://github.com/pepperhorn/mybuddy/pull/16).

## Goal and scope

Surface sweep closures to the owner even when there was no Telegram edit, and let the sweep find and close snoozed alerts. Changed only the 0013 handoffs, README, alert/digest/state commands, audit schema/types, and their Telegram tests. Gates, inbound, Telegram client, prompts, policy, and ledger are unchanged.

## Acceptance and decisions

- The digest uses one audit cursor for dry-run decisions and sweep closures. It advances only after send and counts overflow once. Closures alone send a digest. The section is omitted when empty, shows up to 20 rows and an overflow count, and leaves the message within 4096 characters.
- Closure rows include ID, project and title from state, a plain-language reason, and the Telegram edit result. Codes and hashes are redacted before truncation. Owner resolutions are excluded. The closure audit now records an optional typed edit result after the edit attempt, without copying Telegram text. Pre-existing audit entries still load and show unknown edit status. If the process is killed between state commit and audit append, the closure can be missing from the digest.
- Snoozed alerts pass through the same checks as open alerts and are included in the sweep listing. Closing clears the snooze and prevents a reminder. The one existing test asserting snoozed alerts stayed open was updated because that behavior was explicitly reversed.
- GBrain context: projects/mybuddy. No write-back by the implementer.

## Verification

`bun install && bun test && bunx tsc --noEmit` passed after the pre-push review. Tests used temporary state and fake Telegram and GitHub calls. No live Telegram or state access.

```text
287 pass
0 fail
1727 expect() calls
Ran 287 tests across 13 files. [12.68s]
```

Open questions: none. Cross-model review and rollout remain with the lead.

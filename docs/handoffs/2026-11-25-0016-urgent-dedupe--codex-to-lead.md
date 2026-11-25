# Handoff: 0016 — Urgent text dedupe (codex → lead)

- **Date:** 2026-11-25
- **Type:** return
- **Ledger:** 0016 · **Spec:** [Alerts](../specs/0001-thread-supervisor.md#alerts) · **Plan:** none
- **Branch:** `orch/0016-urgent-dedupe` · **Worktree:** T3 implementation worktree
- **Base:** `529c55a` · **Port:** none
- **Dispatch:** [0016 brief and receiver ack](2026-11-25-0016-urgent-dedupe--lead-to-codex.md)

## Goal and scope

Send repeated plain `Urgent:` texts at most once per hour when state is healthy. The task owns the notify `--text` path, the optional state field, notify tests, README, and its handoffs. Gates, inbound, Telegram client, prompts, and policy are unchanged.

## Return

- **Outcome:** done. Exact-match urgent repeats are skipped with exit 0 and a suppression flag. After 60 minutes a new delivery reports the count and resets it. Different messages and routine confirmations send immediately, and pause does not block urgent text.
- **PR:** [#18](https://github.com/pepperhorn/mybuddy/pull/18), draft against `main`.
- **Commits:** `56556c7` ack, `d1fffb0` implementation, plus this handoff.
- **Decisions made:** Use the existing state lock across lookup, send, and save. Old state files need no migration. The newest 20 delivered texts are kept as SHA-256 hashes with timestamps and counts, with the oldest delivery dropped first. Failed state reads or suppression saves fall back to delivery. Once Telegram has been called, a state error cannot trigger a second send. At Telegram’s text limit, keep the complete alert and omit the count suffix.
- **Open questions and out-of-scope issues:** none.
- **Follow-up:** cross-model review. Nothing was merged or deployed.
- **GBrain:** [default:projects/mybuddy] checked for project context. No write-back by implementer.

## Verification

`bun install && bun test && bunx tsc --noEmit` exited 0. Test tail:

```text
 296 pass
 0 fail
 1765 expect() calls
Ran 296 tests across 13 files.
```

All urgent tests use fake Telegram and isolated state. No real Telegram messages were sent and the real state directory was not used.

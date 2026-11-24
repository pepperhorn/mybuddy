# Handoff: 0011 — Telegram tap receipt (codex → lead)

- **Date:** 2026-11-25
- **Type:** return · **Ledger:** 0011 · **Plan:** none
- **Spec:** [0001, One-tap buttons](../specs/0001-thread-supervisor.md#one-tap-buttons-decided-2026-11-24)
- **Dispatch and receiver ack:** [0011 brief](2026-11-25-0011-tap-receipt--lead-to-codex.md)
- **Branch:** `orch/0011-tap-receipt` · **Worktree:** `t3-75d824ea-a97dfb189c94095a`
- **Base:** `87a48da` · **Ack:** `b80a500` · **Implementation:** `4072afb`
- **PR:** [#14](https://github.com/pepperhorn/mybuddy/pull/14) · **Outcome:** done

## Goal and scope
Give each owner button tap with a message a visible reply to that alert before gate work. Changed only `src/commands/inbound.ts`, `tests/inbound/inbound.test.ts`, the Telegram section of `README.md`, and the two 0011 handoffs. No gate, core, Telegram-client, policy, or prompt changes.

## Acceptance and decisions
- After the callback acknowledgment attempt, send one 👍 receipt using the tapped message ID. An actionable tap gets “Working on”; the rest get “already handled.” Only a unique stored message match supplies the ID for a non-actionable tap. Never copy the message text or code.
- The receipt checks the configured owner and chat independently of action proof. It sends nothing for a different user or chat, a missing message, or an ordinary update. The existing parser and gate still decide all actions.
- Send outside the state lock. Receipt send failures return `receipt: "failed"` without changing the action, its exit status or final `reply`. No retries. Inbound prompt step 4 still sends only the final confirmation.
- Fixture coverage verifies the reply target and order (including before GitHub reads), stale and invalid callbacks, unchanged decision/audit shape, and successful action after a failed send.
- GBrain context: `projects/mybuddy`. Receipt latency still includes agent startup.

## Verification

`bun install && bun test && bunx tsc --noEmit` completed with exit 0:
```text
273 pass
0 fail
1596 expect() calls
Ran 273 tests across 13 files. [21.13s]
```
Two earlier default runs timed out in unchanged CLI-subprocess tests. A separate 30-second-timeout run also passed all 273 tests and type checking. No test-runner settings changed.

## Open questions and follow-ups
None for implementation. Lead owns review and any rollout. No live Telegram messages, setup invocation, or T3 task changes were made.

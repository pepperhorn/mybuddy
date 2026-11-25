# Handoff: 0012 — Close alerts handled outside Telegram (codex → lead)

- **Date:** 2026-11-25
- **Type:** return · **Ledger:** 0012 · **Plan:** dispatch brief
- **Spec:** [Alerts handled outside Telegram](../specs/0001-thread-supervisor.md#alerts-handled-outside-telegram-decided-2026-11-25)
- **Dispatch and receiver ack:** [0012 brief](2026-11-25-0012-close-handled-alerts--lead-to-codex.md)
- **Branch:** `orch/0012-close-handled-alerts` · **Worktree:** `t3-b6c7d521-00812ae29b198878`
- **Base:** `b5ea9db` (docs on `5d20cc3`) · **Ack:** `5dd9661` · **Implementation:** `7082486`
- **PR:** [#15](https://github.com/pepperhorn/mybuddy/pull/15) · **Outcome:** done

## Goal and scope

Close stale Telegram alerts when the owner handles them in T3. Update the original message when possible and never send a new message for closure.

Changed only the two 0012 handoffs, `README.md`, the sweep prompt and its tests, `src/commands/{alert,notify,state}.ts`, `src/core/{state,types}.ts`, `src/telegram/client.ts`, and Telegram tests. The CLI discovers the new command by filename. No changes to the gates, proof, inbound, policy, ledger, or setup.

## Acceptance and decisions

- `buddy alert close` resolves matching open alerts under the state lock, removes them from the held queue, and records the reason and time plus one agent audit entry per closure. It emits no action marker and leaves the action cap, flags, and thread positions alone. A mixed result has exit 2 and lists both closures and refusals. Dry run allows closure. Pause blocks closure, including a pause that lands during the GitHub read.
- PR closures use a host-pinned GitHub read of the alert's saved PR URL. A refused `merged` check can report a confirmed alternate reason so the sweep can request it once. That second call verifies GitHub again. A failed lookup or an identity or reason mismatch does not close the alert on PR evidence.
- A new individual alert is marked eligible for a footer. Telegram's keyboard-removal response supplies the exact original text, including the code, for `editMessageText`. That text stays in the Telegram client and the code is neither stored nor printed. Older alerts with stored keyboard metadata get keyboard removal only. Held alerts and batches get no edit. A failed edit leaves the alert resolved and returns `edited: false`. [Telegram Bot API](https://core.telegram.org/bots/api#editmessagereplymarkup)
- `state status` provides an allowlisted `openAlerts` summary in place of raw alert records. The sweep uses it after reconciliation and on unchanged, settled, or snoozed threads without making a new disposition for those threads. The synthetic supervisor-status confirmation is excluded. Disposition, reminder, digest, and inbound proof rules did not change. The digest lists dry-run decisions, so the closure audit does not enter it.
- GBrain context: `projects/mybuddy`. T3 metadata reads of the implementation thread confirmed the message fields, backward paging via `earlierPosition`, and pending-request `requestIds`. No T3 tasks were modified.

## Verification

`bun install && bun test && bunx tsc --noEmit` completed with exit 0 after the pre-push cleanup. Tests used temporary state and fake GitHub and Telegram calls. No real Telegram operations, setup runs, or real state access.

```text
285 pass
0 fail
1709 expect() calls
Ran 285 tests across 13 files. [9.22s]
```

## Open questions and follow-ups

None for implementation. The lead owns cross-model review and rollout. Live Telegram delivery was not exercised. A resolution can stick even if Telegram removes the keyboard but fails to add the footer. No edit is retried.

# Handoff 0026-t4 — Deduplicate repeat asks (codex → lead)

- Date: 2026-12-05
- Type: return
- Ledger: 0026-t4
- Branch: `orch/0026-t4-dedupe-asks`
- Worktree: `/home/shaun/.t3/worktrees/mybuddy/t3-c211ec56-244e6f8d69ccec93`
- Base: `8f64c4f` with dispatch docs at `9e9d38d`
- Initial code commit: `a9cd802d9d39428806782e5b2688b428ed39403d`
- PR: [#32](https://github.com/pepperhorn/mybuddy/pull/32)
- Status: ready for re-review

## Outcome

AC8 is implemented. `buddy notify` reuses an open or snoozed answer alert for the same request ID on the same thread, even when its fingerprint changes. It keeps the original alert and sends a reminder only when `reminderDue` permits it.

See the [spec](../specs/0026-relay-trust.md), [plan](../plans/0026-relay-trust.md#t4--deduplicate-repeat-asks-e), and [dispatch handoff](2026-12-05-0026-t4-dedupe-asks--lead-to-codex.md).

## Scope and acceptance

- `src/commands/notify.ts` keeps fingerprint matching and existing supersession. Tests cover the same fingerprint, the same request with a different fingerprint, snooze expiry, and both owner-only transitions.
- `prompts/sweep.md` sends the first alert when an ask needs Shaun's input, even if he was asked in chat. It suppresses another alert or relay for the same ask while that thread has an open or snoozed alert. It keeps the pending-question path and applies the existing ph-orch merge rule to first alerts.
- Recommendations state Shaun's decision or instruction. If there is none to offer, the sweep sends a question alert for a reply in words.
- `src/commands/inbound.ts` tells Shaun when merge approval was not passed to the lead. Refusal reasons, exit codes, and relay decisions are unchanged.
- Tests are limited to `tests/telegram/telegram.test.ts` and the sweep prompt checks in `tests/inbound/prompts.test.ts`. The only docs changed are the two task handoffs. Owner proof, gates, and T2 files are unchanged.

## Decisions made

Request-ID matching runs beside fingerprint matching in the existing state lock. It preserves the original alert ID, message, and recommendation. A different owner-only mode still replaces the old alert rather than reusing its keyboard.

The [first review](https://github.com/pepperhorn/mybuddy/pull/32#pullrequestreview-6200624571) found that the original sweep rule could suppress first alerts. The lead confirmed that only repeats should be suppressed. The prompt tests pin both the first ph-orch merge alert and the no-repeat rule.

GBrain `projects/mybuddy` records the existing reply-to proof rule. Telegram tests used stubs and temporary state.

## Verification

```sh
bun install
bun run ci
```

```text
355 pass
0 fail
$ bunx tsc --noEmit
355 pass; tsc clean
```

The original regression tests reproduced duplicate sends for open and snoozed requests and the misleading merge refusal reply. Both new prompt tests failed before the review fix and passed after it.

## Follow-up

No open questions. The lead owns review and merge.

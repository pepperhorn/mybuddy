# Handoff 0026-t4 — Deduplicate repeat asks (codex → lead)

- Date: 2026-12-05
- Type: return
- Ledger: 0026-t4
- Branch: `orch/0026-t4-dedupe-asks`
- Worktree: `/home/shaun/.t3/worktrees/mybuddy/t3-c211ec56-244e6f8d69ccec93`
- Base: `8f64c4f` with dispatch docs at `9e9d38d`
- Code commit: `a9cd802d9d39428806782e5b2688b428ed39403d`
- Status: ready for review

## Outcome

AC8 is implemented. `buddy notify` reuses an open or snoozed answer alert for the same request ID on the same thread, even when its fingerprint changes. It keeps the original alert and sends a reminder only when `reminderDue` permits it.

See the [spec](../specs/0026-relay-trust.md), [plan](../plans/0026-relay-trust.md#t4--deduplicate-repeat-asks-e), and [dispatch handoff](2026-12-05-0026-t4-dedupe-asks--lead-to-codex.md).

## Scope and acceptance

- `src/commands/notify.ts` keeps fingerprint matching and existing supersession. Tests cover the same fingerprint, the same request with a different fingerprint, snooze expiry, and both owner-only transitions.
- `prompts/sweep.md` skips questions the lead has already asked, keeps the answer-alert path for pending T3 requests, and reuses fingerprints across sweeps. It requires an explicit request to Shaun before alerting on a ph-orch merge, draft or not.
- `src/commands/inbound.ts` tells Shaun when merge approval was not passed to the lead. Refusal reasons, exit codes, and relay decisions are unchanged.
- Tests are limited to `tests/telegram/telegram.test.ts` and the sweep prompt checks in `tests/inbound/prompts.test.ts`. The only docs changed are the two task handoffs. Owner proof, gates, and T2 files are unchanged.

## Decisions made

Request-ID matching runs beside fingerprint matching in the existing state lock. It preserves the original alert ID, message, and recommendation. A different owner-only mode still replaces the old alert rather than reusing its keyboard.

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

Before the fix, the focused tests reproduced duplicate sends for open and snoozed requests and the misleading merge refusal reply. The pre-push cleanup removed a redundant fingerprint instruction, and the full checks passed again.

## Follow-up

No open questions. The lead owns review and merge. The draft PR opened from this branch will link here.

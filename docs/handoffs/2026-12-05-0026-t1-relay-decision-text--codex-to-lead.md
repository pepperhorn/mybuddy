# Handoff: 0026-t1 — Relay decision text and owner-only alerts (codex → lead)

- **Date:** 2026-12-05
- **Type:** return
- **Ledger:** 0026-t1 · [Spec](../specs/0026-relay-trust.md) · [Plan](../plans/0026-relay-trust.md) (T1)
- **Dispatch:** [Lead to codex](2026-12-05-0026-t1-relay-decision-text--lead-to-codex.md)
- **Branch:** `orch/0026-t1-relay-decision-text`
- **Worktree:** `/home/shaun/.t3/worktrees/mybuddy/t3-a8fa16fb-ac8df3a115c0d10e`
- **PR:** [Draft against main for this branch](https://github.com/pepperhorn/mybuddy/pulls?q=is%3Apr+head%3Aorch%2F0026-t1-relay-decision-text)
- **Base commit:** `f302d6e` (dispatch docs on top of `ea4528f`)
- **Port:** none
- **Outcome:** done

## Goal

Return complete Telegram decision text from inbound and record it on the authorising audit entry. Make owner-only alerts informational.

## Scope and acceptance

- **AC1, AC2 and AC4:** Attention decisions, replies, denials and go-aheads name the alert. Go-aheads include the ask and recommendation where present. The prompt posts the CLI's text and the marker points to the audit entry for that same text.
- **AC3 and AC7:** The sweep writes `--recommend` for the receiving thread, asks for words when it has no concrete instruction, and uses `--owner-only` for actions Shaun must take himself. Owner-only alerts have no buttons or reminders. Replies and taps are refused without resolving the alert.
- Only dispatch-owned files changed, plus the relay text assertions and AC4 coverage granted in `021a791` for [`tests/inbound/inbound.test.ts`](../../tests/inbound/inbound.test.ts). The answer path, merge path and gate files are unchanged.

## Decisions made

- The audit entry has optional `decision`, `alertId` and `ownerProven` fields. T2 can distinguish a proven reply from a hand-typed ID. The latter can still relay or deny as before, but does not count as proven. A go-ahead adds text to the existing gate entry for the same alert and thread.
- `--owner-only` takes no action. If the same fingerprint was sent before as relayable, the owner-only notice replaces it. Quiet-hours delivery keeps the notice out of reply batches.
- GBrain context: `[default:projects/mybuddy]`. The spec and dispatch handoff define current scope.

## Verify with

```sh
bun install
bun run ci
```

## Verification output

```text
338 pass
0 fail
$ bunx tsc --noEmit
338 pass; tsc clean
```

The tests used temporary state and stubbed Telegram and GitHub calls. No open questions for T1.

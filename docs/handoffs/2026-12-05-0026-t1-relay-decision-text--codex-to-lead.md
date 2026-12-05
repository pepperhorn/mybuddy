# Handoff: 0026-t1 — Relay decision text and owner-only alerts (codex → lead)

- **Date:** 2026-12-05
- **Type:** return
- **Ledger:** 0026-t1 · [Spec](../specs/0026-relay-trust.md) · [Plan](../plans/0026-relay-trust.md) (T1)
- **Dispatch:** [Lead to codex](2026-12-05-0026-t1-relay-decision-text--lead-to-codex.md)
- **Branch:** `orch/0026-t1-relay-decision-text`
- **Worktree:** `/home/shaun/.t3/worktrees/mybuddy/t3-a8fa16fb-ac8df3a115c0d10e`
- **Base commit:** `f302d6e` (dispatch docs on top of `ea4528f`)
- **Port:** none
- **Status:** blocked

## Goal

Return complete Telegram decision text from inbound and record it on the authorising audit entry. Make owner-only alerts informational.

## Scope

- **In:** AC1, AC2, AC3, AC4 (relay, deny and go-ahead) and AC7. File ownership is listed in the dispatch handoff.
- **Out:** Gate and merge changes, answer-path changes, and T3-owned tests.

## Blocking question

May T1 update only the affected relay fixtures and assertions in [`tests/inbound/inbound.test.ts`](../../tests/inbound/inbound.test.ts), leaving the gate, merge and answer tests untouched? The plan assigns `tests/inbound/**` to T3. The expectations at lines 181 and 229 require `next.text` to equal the bare recommendation, and lines 300, 307, 418 and 490 require bare reply text. AC1 and AC2 require the full named decision in those same fields. Adding a test in an owned directory cannot make the existing assertions pass.

## Verify with

```sh
bun install
bun run ci
```

## Context and return

- GBrain project context: `[default:projects/mybuddy]`. The spec and dispatch handoff define current scope.
- Receiver acknowledgement committed as `e815dc3`. `bun install` succeeded. No source files changed. No CI run, push or PR.

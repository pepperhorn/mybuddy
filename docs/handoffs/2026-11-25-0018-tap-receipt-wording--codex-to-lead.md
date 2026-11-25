# Handoff: 0018 — Accurate tap receipt (codex → lead)

- Date: 2026-11-25 · Type: return · Outcome: done
- Brief: [0018 dispatch](2026-11-25-0018-tap-receipt-wording--lead-to-codex.md) · Spec: [0001](../specs/0001-thread-supervisor.md) · No separate plan
- Branch: `orch/0018-tap-receipt-wording` · Worktree: `t3-aa7a870c-5ee19e27a2e35de1`
- PR: [#21](https://github.com/pepperhorn/mybuddy/pull/21) (draft against `main`)

## Goal and scope

A tap that still needs text now replies “👍 Got it. #<id> needs your answer in words.” Both alert types stay open with the same final reply. Acting, resolved, held, snoozed and unknown alert receipts are unchanged.

Owned files were `src/commands/inbound.ts` (receipt selection only), `tests/inbound/**`, and the two 0018 handoffs. No change to callback timing, proof, gates, actions or Telegram setup.

## Verification

```sh
export MYBUDDY_STATE_DIR="$(mktemp -d)"
bun install && bun run ci
```

```text
311 pass
0 fail
$ bunx tsc --noEmit
311 pass, tsc clean
```

Both fixture cases reproduced “was already handled” before the fix. They now check the exact receipt, callback order, unchanged final reply, open alert, intact keyboard and absence of the code. Existing tests cover the unchanged receipt kinds. No live Telegram traffic or real state file access.

## Decisions and follow-ups

The two existing text-request outcomes mark the receipt with the alert ID. Receipt selection does not compare reply strings or repeat the decision logic. GBrain context: `default:projects/mybuddy`.

No open questions or out-of-scope issues. Next step is lead review of the exact draft head.

Implementation commit: `104aee8`.

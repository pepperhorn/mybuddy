# Handoff: 0021 — Refused tap receipt (codex → lead)

- Date: 2026-11-25 · Type: return · Outcome: done
- Brief: [0021 dispatch](2026-11-25-0021-forged-tap-receipt--lead-to-codex.md) · Spec: [0001](../specs/0001-thread-supervisor.md) · No separate plan
- Branch: `orch/0021-forged-tap-receipt` · Worktree: `t3-5576485f-3221d15cd4f8f987`
- Base: `e992d78` · Implementation: `1de160b` · PR: [#24](https://github.com/pepperhorn/mybuddy/pull/24), draft against `main`

## Goal and scope

Refused taps on a recognized open alert message say the button is invalid and ask for a reply with y or n. Tests cover wrong and missing proof and mismatched bindings, with unchanged callback answers, exit code, final reply and alert state. No gate call or code in the receipt.

Only `src/commands/inbound.ts` (receipt selection), `tests/inbound/inbound.test.ts` and the two 0021 handoffs changed. No proof, gate, action, deployment or live Telegram changes.

## Verification

```sh
export MYBUDDY_STATE_DIR="$(mktemp -d)"
bun install && bun run ci
bun run ci --report  # after pushing the draft head
```

```text
320 pass
0 fail
$ bunx tsc --noEmit
320 pass, tsc clean
```

The regression failed before the fix. A repeat hit six existing CLI/prompt timeouts at the five-second limit. No real messages or state files used.

## Decisions and follow-ups

Shaun confirmed that unrecognized message IDs keep the generic receipt. The receipt labels only by the existing stored message binding and never looks up the quoted alert ID. Acting, answer-in-words, resolved, held, snoozed and unknown receipts stay unchanged. GBrain context: `default:projects/mybuddy`.

No open questions. Lead to arrange review of the draft head. Test timeout work is tracked separately in 0020.

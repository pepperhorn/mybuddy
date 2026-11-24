# Handoff 0010 — Telegram reaction approval (Codex → lead)

- **Date** 2026-11-24
- **Type** Return
- **Ledger** [0010](../wip/LEDGER.md) · **Spec** [Inbound reactions](../specs/0001-thread-supervisor.md#reactions-decided-2026-11-24) · **Plan** None for this quick item
- **Branch** `orch/0010-reaction-approval` · **Worktree** `/home/shaun/.t3/worktrees/mybuddy/t3-002a9806-26a6b82a12908322`
- **PR** [Draft #13](https://github.com/pepperhorn/mybuddy/pull/13)
- **Base commit** `6d2f5df` · **Receiver acknowledgement** `ead6ee9`
- **Port** None
- **Status** Blocked

## Goal

Make a newly added 👍 or 👎 from the configured owner and chat act like a proven yes or no for one open, unheld alert. [Dispatch handoff](2026-11-24-0010-reaction-approval--lead-to-codex.md)

## Scope

- **In scope** Telegram reaction parsing, inbound dispatch, registration and read-back expectations, local tests, and the Telegram runbook.
- **Owned files** `src/telegram/parse.ts`, `src/commands/inbound.ts`, `src/inbound/**`, allowed-update handling in `scripts/setup.ts`, `tests/telegram/**`, `tests/inbound/**`, the Telegram and webhook setup sections of `README.md`, conditional inbound prompt wording and its prompt test, and the two 0010 handoffs.
- **Reserved** Gates, `src/core/**`, and `policy.yaml`. The lead owns webhook registration and T3 task configuration.

## Acceptance criteria and blocker

Reaction approval must use the existing merge, approve, and answer gates with the same effects as a proven reply. The [inbound gate adapter](../../src/inbound/gated.ts#L14) can currently submit only a code file. The [merge gate](../../src/commands/gate.ts#L138) and [approve/answer gate](../../src/gate/action.ts#L71) verify the original code against the alert's stored hash. [Alert creation](../../src/core/alerts.ts#L21) generates that code randomly and persists only its hash. Telegram's [reaction update](https://core.telegram.org/bots/api#messagereactionupdated) supplies the actor and message ID. A match can establish the proof described in the spec, but it cannot furnish the existing gate's required code.

The full acceptance criteria in the dispatch handoff remain pending. This draft records the blocked implementation and the receiver acknowledgement.

## Verify with

```sh
bun install && bun test && bunx tsc --noEmit
git diff --stat main...HEAD
```

## Known gotchas

- GBrain project context came from `projects/mybuddy`. The current repo spec records the reaction decision.
- A quiet-hours message ID shared by several alerts identifies a batch even after all but one of those alerts have been resolved.

## Open question

Can the lead amend ownership to include `src/commands/gate.ts` and `src/gate/action.ts`? Those files own the proof checks for the three gated actions. The implementation needs a way to carry authenticated reaction proof on the internal inbound call and revalidate the alert under the gate's state lock. Merge must retain its stored-head check.

## Return

- **Outcome** Blocked at the proof interface. Changed only the 0010 handoffs.
- **Verification output** Bun installed 7 packages. `261 pass`, `0 fail`, 13 test files. TypeScript exited 0. This verifies the baseline, with reaction behaviour still pending.
- **Decisions made** Stopped at the file ownership boundary. Preserving the stored hash keeps valid replies and in-flight gate checks working while the scope question is resolved.
- **Follow-up** Once ownership is updated, cover a stale reaction approval while the gate reads GitHub, including concurrent resolution and the existing pinned-head check. Go-live remains a lead task after merge.

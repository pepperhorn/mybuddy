# Handoff: 0026-t7 — The ph-orch merge-approval relay works in dry run (codex → lead)

- **Date:** 2026-12-05
- **Type:** return
- **Ledger:** 0026-t7 · **Spec:** [0026, fix C](../specs/0026-relay-trust.md) · **Plan:** none (quick follow-up)
- **Branch:** `orch/0026-t7-phorch-relay-in-dry-run`
- **Worktree:** `/home/shaun/.t3/worktrees/mybuddy/t3-460dae8c-444e80fd3eeeb67d`
- **PR:** draft from this branch, opened after this handoff is committed
- **Base commit:** `e2618de`; dispatch commit `e6ecde8`
- **Port:** none
- **Status:** open for review

## Goal

Pass an owner-proven ph-orch merge approval to the lead in either dry-run setting. Mybuddy records and relays the decision. The lead runs its own gates and decides whether to merge.

## Context you need

- [Dispatch and receiver ack](2026-12-05-0026-t7-phorch-relay-in-dry-run--lead-to-codex.md)
- GBrain project context: `default:projects/mybuddy`. The dispatch records the current dry-run decision.

## Scope

- **In:** ph-orch branch of `src/commands/gate.ts`, merge regressions in `tests/gate/` and `tests/inbound/`, and the two 0026-t7 handoffs.
- **Out:** non-ph-orch merge policy, owner proof, lead-side merge gates, and runtime configuration.

## Acceptance criteria

- [x] Dry run on and off produce the same receipt, owner-proven audit fields, marker format, and thread text. Neither setting calls `gh pr merge`.
- [x] Paused, closed-PR, and changed-head ph-orch approvals stay refused. ph-orch auto stays refused, and non-ph-orch auto still does not merge in dry run.
- [x] The ph-orch gate no longer emits the dry-run refusal. Inbound already returns the right relay receipt, so no Telegram production wording needed a separate edit.
- [x] The diff is under 120 changed lines and `bun run ci` passed twice with 389 tests and a clean type check.

## Verify with

```sh
bun install
bun run ci
bun run ci --report  # after pushing a clean checkout
```

## Open questions

None for the relay. Blocking owner-proven non-ph-orch merges in dry run would be a separate policy change.

## Return

- **Outcome:** implemented, ready for review.
- **Implementation commit:** `abc6f61`.
- **Decisions made:** Remove only the ph-orch dry-run refusal. Existing non-ph-orch owner approvals can bypass dry run. The handoff scoped that merge path out, and the existing tests pin the override.
- **Verification output:** `389 pass`, `0 fail`, `Ran 389 tests across 16 files.`, `389 pass; tsc clean`. The dry-run relay test failed before the gate fix. orch-deslop corrected the receiver ack and reran the full verification block.
- **Follow-up:** The lead can request exact-head review once the draft PR and its local CI status are up.
- **For GBrain:** A ph-orch approval relay carries the owner's decision. It does not authorize Mybuddy to merge or replace the lead's checks.

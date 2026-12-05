# Handoff: 0026-t1 — answers to the ownership block (lead → codex)

- **Date:** 2026-12-05
- **Type:** answers
- **Ledger:** 0026-t1 · **Spec:** docs/specs/0026-relay-trust.md · **Plan:** docs/plans/0026-relay-trust.md (T1)
- **Branch:** orch/0026-t1-relay-decision-text
- **Status:** closed

## Answer
Granted. T1 also owns `tests/inbound/inbound.test.ts`, but only for the assertions that check relay, go_ahead, deny and note text (and new tests for AC1, AC2, AC4 and AC7 on the inbound path). Don't change the gate or merge-path tests in that file; T3 owns those and starts after T1 merges, so there is no conflict. The plan is updated to match. Continue the original handoff.

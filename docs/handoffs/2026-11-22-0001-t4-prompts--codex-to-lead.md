# Handoff 0001-t4 — Supervisor inbound, prompts, setup, and runbook

- **Date** 2026-11-22
- **Type** return, Codex to lead
- **Ledger** 0001
- **Branch** `orch/0001-t4-prompts`
- **Worktree** `/home/shaun/.t3/worktrees/mybuddy/t3-533d3e47-2a2b50da71fa5a6d`
- **Base** `b0a98bd`, the dispatch commit on top of `ab2d7e5`
- **Port** none
- **PR** [Draft PR #4](https://github.com/pepperhorn/mybuddy/pull/4)
- **Status** review round 1 addressed

## Goal and context

Complete inbound Telegram decisions and the two supervisor prompts, then
provide a webhook setup script and rollout runbook. The [spec](../specs/0001-thread-supervisor.md),
[plan, T4](../plans/0001-thread-supervisor.md#t4--inbound-handling-prompts-setup-runbook),
and [dispatch handoff and acknowledgement](2026-11-22-0001-t4-prompts--lead-to-codex.md)
govern the behavior. GBrain project context came from `projects/mybuddy`.

## Scope

- **In** Inbound dispatch, prompt and runbook authoring, webhook registration
  and removal code, owner proof for loosening and cap resets, thread-bound
  reconciliation, and the leading `#` requirement for typed alert IDs.
- **Out** Live Telegram calls, secrets, scheduled task creation, and live
  merges. The lead owns rollout after review.
- **Owned files** `src/commands/inbound.ts`, `src/inbound/**`, `prompts/**`,
  `scripts/**`, `README.md`, `tests/inbound/**`, and both task handoffs.
  The approved follow-ups also cover `src/commands/{state,reconcile}.ts`,
  `src/gate/reconcile.ts`, `src/telegram/parse.ts`, `src/core/types.ts`,
  and their matching tests.

## Initial verification

```text
bun install — 7 packages installed
bun test — 209 pass, 0 fail, 951 assertions across 12 files
bunx tsc --noEmit — exit 0, no diagnostics
git diff --check — exit 0
```

The full suite also passed with both Telegram credential variables removed
and Bun env-file loading disabled. Tests exercise the normal CLI dispatch
and safe output, gates through fake GitHub, and webhook registration,
read-back, removal, and send through injectables. The state, parser, and
reconciliation regressions failed on the baseline. The scope check
against local `main` showed only owned files.

## Initial return

- **Outcome** Implemented and verified in fixtures. AC6 and AC7 are covered
  by automated tests. AC8's prompts and setup script are ready for the
  lead's live round trip. AC9 passed.
- **Commits** `420af74` acknowledgement, `d6826da` implementation, and
  the commit carrying this return handoff.
- **PR** The draft PR for the branch links to this handoff.
- **Decisions made**
  - Inbound stages a mode-600 proof file in a private temp directory and
    removes it after the gate returns or throws. The merge wrapper checks
    proof and the pinned head again at the GitHub write boundary while
    the existing gate holds its state lock. This blocks automatic
    fallback if a concurrent sweep supersedes the alert.
  - A denial is a relay of the owner's decision. Merge confirmations
    use separate thread-bound relay audit entries because the GitHub
    merge gate audit has no thread ID. Reconciliation checks successful
    action labels and consumes their markers under the state lock.
  - For `yes` on approve/answer, the protected action gate retains its
    existing internal `humanSpoke` call after verifying proof.
    `inbound` calls it directly for verified merge/attention approvals,
    denials, and relays. Moving the protected helper call itself under
    `inbound` would require permission to change `src/gate/action.ts`.
    The sweep and state CLI have no proofless counter-reset path.
  - Reconciliation pauses before sending its urgent Telegram alert. A
    sweep interrupted after marker consumption but before checkpointing
    can encounter the same marker on restart and pause for owner review.
- **Follow-ups** Verify T3 Connect's webhook URL, owner and chat filters,
  replay handling, permission mode, and live `/status` round trip when
  setting up the tasks. Confirm the target T3 request's available answer
  fields can carry the marker. A request format that cannot carry it
  escalates to Shaun.
- **For GBrain** If an existing gate can fall back from a human decision
  to auto, an inbound wrapper needs to keep the original proof and head
  valid at the write boundary, even after prechecking the reply.

## PR #4 review round 1

[Changes-requested review](https://github.com/pepperhorn/mybuddy/pull/4#pullrequestreview-6009895901)
at `3e156a0`. The lead expanded ownership for the audit writers and schema
and the gate, log, and notify commands. The merge policy in
`src/gate/merge.ts` and GitHub implementation were untouched.

1. Audit writers assign origin and optional action in code. Entries with
   no origin read as `agent`. `buddy log` cannot set origin or action.
   Reconciliation requires a successful gate or inbound posting action
   bound to the thread. Each of the three review probes now pauses.
2. The question alert stores the exact displayed recommendation after
   Telegram line normalization and truncation. Inbound returns it with
   the gate's request ID. A legacy alert lacking that field stays open
   and asks the owner to reply with the answer in words, which is relayed.
3. `buddy reconcile --position <n>` advances the checkpoint and consumes
   markers in one state transaction. Already consumed markers at a saved
   or earlier position can be replayed. A later reuse still pauses.
   The sweep skips disposition when the command reports a replay. A
   downstream failure can occur after the checkpoint advances, so the
   urgent alert is the recovery signal for that run.
4. The sweep collects leading markers only in user-role messages after
   the saved position. Assistant and tool echoes are excluded.
5. Both sweep and inbound merge confirmations use the thread-bound
   marker from the gate's durable completion entry. Inbound returns
   `next.type: "note"` with fixed text and the same marker. There is
   one authorization marker for the confirmation.
6. For a merge alarm the CLI attempts delivery once. It tells the prompt
   to stop after either confirmed or uncertain delivery. The prompt
   records an uncertain delivery in the run.

Nine regressions failed on the original head, covering all six findings.
The commands and flags in both prompts and the README were cross-checked
against the command implementations and setup entry point.

```text
224 pass
0 fail
1009 expect() calls
Ran 224 tests across 13 files.
bunx tsc --noEmit exited 0 with no diagnostics.
git diff --check exited 0.
```

Live Telegram and scheduled task rollout are still with the lead.

# Handoff 0001-t1 — Supervisor core (Codex to lead)

- **Date** 2026-11-22
- **Type** return
- **Ledger** 0001
- **Branch** `orch/0001-t1-core`
- **Worktree** `/home/shaun/.t3/worktrees/mybuddy/t3-907b1231-c131e4f696924764`
- **Base** `f223268` (the dispatch commit on top of `543fa53`)
- **PR** [Draft PR #1](https://github.com/pepperhorn/mybuddy/pull/1)
- **Port** none
- **Status** closed

## Goal

Deliver the Bun CLI and the shared policy, state, audit, alert and counter interfaces for T2–T4.

## Context

[Spec](../specs/0001-thread-supervisor.md), [plan, task T1](../plans/0001-thread-supervisor.md), and [dispatch handoff and acknowledgement](2026-11-22-0001-t1-core--lead-to-codex.md).

## Scope

- **In** Bun scaffold, validated policy, locked state, audit JSONL, alert records and code verification, shared action counter, dynamic CLI dispatch, and the `state` and `log` commands.
- **Out** Telegram, GitHub gates, reconciliation, prompts, setup, and the runbook.
- **Files owned** `package.json`, `bun.lock`, `tsconfig.json`, `bin/buddy`, `policy.yaml`, `src/cli.ts`, `src/core/**`, `src/commands/state.ts`, `src/commands/log.ts`, `tests/core/**`, and the two T1 handoffs.

## Acceptance

- [x] AC1. The checked-in policy matches the plan. The loader validates known fields, resolves overrides, and handles quiet hours across midnight.
- [x] AC2. Twenty separate writers produced twenty state increments and twenty audit entries. A killed writer released the lock without publishing its changes. Corrupt state and an incomplete audit line produced errors.
- [x] AC9 for T1. Installation, tests, and strict type checking passed. Alert code persistence checks used fixtures and verified that only the hash was stored.
- [x] All T1 named tests pass. The dispatcher returns JSON, the state and log subcommands work from a different working directory, and the shared exports match the plan.

## Verify with

```bash
bun install
bun test && bunx tsc --noEmit
git diff --check main...HEAD
git diff --stat main...HEAD
```

```text
bun install v1.4.4 (38afee6c8)
Checked 7 installs across 8 packages (no changes)
bun test v1.4.4 (38afee6c8)

 22 pass
 0 fail
 129 expect() calls
Ran 22 tests across 1 file.

bunx tsc --noEmit exited 0 with no diagnostics.
```

## Decisions and gotchas

- State and audit use separate kernel `flock` locks on stable sidecar files via Bun FFI and glibc. The lock releases when the process exits, and a state update becomes visible at atomic rename. The implementation targets the current Linux/glibc host.
- When the caller supplies a repo, only a case-insensitive repo match can apply project overrides. Unmatched repos use the global defaults. Project deny paths add to the global defaults. A project marked `merge_deploys_prod: true` must bind its repo, and effective auto merge remains a policy error for production deployment.
- A resolved alert's code fails verification, and its ID remains reserved while the alert is retained. The three-character base36 suffix provides 46,656 IDs. The raw code is returned to the alert sender for delivery and the state record stores the SHA-256 hash.
- `state status` returns the persisted state snapshot. `isDryRun` combines the persisted override with policy. CLI mutations return the fields they changed, and `log` returns the audit entry it appended. Audit callers supply summaries suitable for recording.
- GBrain project context came from `projects/mybuddy`. The approved repository spec and plan govern delivery.

## Open questions

None for T1.

## Return

- **Outcome** done, ready for review
- **Commits** `0a00ba7` acknowledgement, `5c0ef785f2fabd5f815ea7f5c2368b26cf84acc6` implementation, and this return handoff
- **Follow-ups** T2 and T3 can consume the exported core interfaces once T1 merges.
  - T2 and T3 callers must avoid nesting `withState`. A nested call in the same process waits 30 seconds for the outer call's lock, then fails. Pass the existing state into helpers that run inside a transaction.
- **For GBrain** A killed writer releases the kernel lock while an uncommitted state change remains invisible. The cross-process fixture exercises this behavior on the target host.

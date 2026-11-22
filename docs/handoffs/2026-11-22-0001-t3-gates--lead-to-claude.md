# Handoff: 0001-t3 — Gates and reconciliation (lead → claude)

- **Date:** 2026-11-22
- **Type:** dispatch
- **Ledger:** 0001 · **Spec:** docs/specs/0001-thread-supervisor.md · **Plan:** docs/plans/0001-thread-supervisor.md (task T3)
- **Branch:** orch/0001-t3-gates · **Worktree:** created by T3
- **PR:** —
- **Base commit:** fa19e7a (your worktree starts from the docs commit made on top of it)
- **Port (if running a server):** none
- **Status:** closed

## Goal
Build the policy gates of the `buddy` CLI: GitHub PR facts, the merge decision and the only code path that merges, the approve and answer gates with the shared cap, and the reconcile check.

## Context you need
- Read the spec in full, then the plan's "Global constraints", "Shared interfaces" and "T3".
- The core from T1 is merged: read `src/core/**`, `src/cli.ts` and `tests/core/**` before writing anything. Commands are files in `src/commands/<name>.ts` exporting `run(args)`; follow `src/commands/state.ts`.

## Scope
- **In:** everything listed under plan task T3.
- **Out:** every other task's work.
- **Files you own:** `src/gate/**`, `src/github/**`, `src/commands/gate.ts`, `src/commands/reconcile.ts`, `tests/gate/**`, and your own handoff files for key `0001-t3`.
- **Do not touch:** `src/core/**`, `src/cli.ts`, `package.json`, `policy.yaml`, `docs/**` other than your handoff files, `AGENTS.md`, `CLAUDE.md`, `.ph-orch.json`, `README.md`. If you need a change in a file you don't own, stop and say so in the return handoff.

## Acceptance criteria
- [ ] Spec AC4, AC5, AC7 and AC9.
- [ ] Every "Acceptance" bullet under plan task T3, including each named test.

## Verify with
```bash
bun install
bun test && bunx tsc --noEmit
```

## Known gotchas / decisions already made
- Never nest `withState` calls in one process: the inner call blocks for 30 seconds and then fails. Do all state work for one command inside a single `withState`.
- No new runtime dependencies (`yaml` and `zod` only). All network and process calls go through an injectable function so tests touch neither the network nor GitHub.
- Tests set `MYBUDDY_STATE_DIR` to a temp directory.
- The merge gate resolves policy with `resolveProject(policy, { repo: facts.repo })` only. `--project` is an audit label and must never select a policy; the review of PR #1 found that a name-only lookup lets the caller pick a lenient project.
- `decideMerge` is a pure function; keep `gh` calls in `src/github/pr.ts` behind an injectable runner.
- GBrain: `projects/mybuddy`. No related gotchas found.

## Open questions
None.

---
## Receiver ack

Understood. I build T3 only: `src/github/pr.ts` (gh facts behind an injectable runner, the one `gh pr merge` call), `src/gate/**` (pure `decideMerge`, approve/answer gate, reconcile), `src/commands/gate.ts` and `src/commands/reconcile.ts`, and `tests/gate/**`. The merge gate resolves policy by `facts.repo` only (`--project` is an audit label). Each command does its state work in one `withState`. No new dependencies, no edits to `src/core/**`, `src/cli.ts`, `package.json`, `policy.yaml` or other docs. Tests use a fake gh runner and a temp `MYBUDDY_STATE_DIR`, and never call `gh pr merge` for real.

---
## Return (implementer → lead; fill in when done, or in a separate …-to-lead.md)

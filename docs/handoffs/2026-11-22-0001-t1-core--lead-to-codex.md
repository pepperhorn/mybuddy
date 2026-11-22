# Handoff: 0001-t1 — Core: policy, state, audit, alerts, CLI shell (lead → codex)

- **Date:** 2026-11-22
- **Type:** dispatch
- **Ledger:** 0001 · **Spec:** docs/specs/0001-thread-supervisor.md · **Plan:** docs/plans/0001-thread-supervisor.md (task T1)
- **Branch:** orch/0001-t1-core · **Worktree:** created by T3
- **PR:** —
- **Base commit:** 543fa53 (your worktree starts from the docs commit made on top of it)
- **Port (if running a server):** none
- **Status:** closed

## Goal
Build the foundation of the `buddy` CLI: the project scaffold, the policy loader, the locked state store, the audit log, alert records with hashed codes, the auto-action counter, and the command dispatcher with the `state` and `log` commands. Three later tasks build on the interfaces you produce, so the names and types in the plan's "Shared interfaces" section are fixed.

## Context you need
- Read the spec in full, then the plan's "Global constraints", "Shared interfaces" and "T1".
- The repo has no code yet. You create the scaffold.

## Scope
- **In:** everything listed under plan task T1.
- **Out:** Telegram, GitHub, gates, prompts, setup scripts (T2–T4).
- **Files you own:** `package.json`, `bun.lock`, `tsconfig.json`, `bin/buddy`, `src/cli.ts`, `src/core/**`, `src/commands/state.ts`, `src/commands/log.ts`, `policy.yaml`, `tests/core/**`, and your own handoff files for key `0001-t1`.
- **Do not touch:** `docs/**` other than your handoff files, `AGENTS.md`, `CLAUDE.md`, `.ph-orch.json`, `README.md`.

## Acceptance criteria
- [ ] Spec AC1, AC2 and AC9.
- [ ] Every "Acceptance" bullet under plan task T1, including each named test.
- [ ] The exported names, signatures and defaults match the plan's "Shared interfaces" exactly.

## Verify with
```bash
bun install
bun test && bunx tsc --noEmit
```

## Known gotchas / decisions already made
- Runtime dependencies are `yaml` and `zod` only. Ask in the return handoff before adding another.
- The state lock must hold across separate processes.
- `policy.yaml` is found from the CLI's own location, not the working directory.
- Tests must set `MYBUDDY_STATE_DIR` to a temp directory and never touch `~/.local/state/mybuddy`.
- GBrain: `projects/mybuddy` (project page). No related gotchas found.

## Open questions
None.

---
## Receiver ack

Acknowledged by Codex on 2026-11-22. I will build the Bun CLI scaffold and
the plan's shared policy, state, audit, alert and counter interfaces. I will
implement the state and log commands, verify the state lock across processes,
and keep changes within the T1 file list. I will commit a return handoff and
open the requested draft PR. No open questions.

---
## Return (implementer → lead; fill in when done, or in a separate …-to-lead.md)

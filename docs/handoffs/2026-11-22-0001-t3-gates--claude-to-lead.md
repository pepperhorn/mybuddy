# Handoff: 0001-t3 — Gates and reconciliation (claude → lead)

- **Date:** 2026-11-22
- **Type:** return
- **Ledger:** 0001 · **Spec:** docs/specs/0001-thread-supervisor.md · **Plan:** docs/plans/0001-thread-supervisor.md (task T3)
- **Branch:** orch/0001-t3-gates · **Worktree:** created by T3 (`git rev-parse --show-toplevel` in the PR comment)
- **PR:** see PR body
- **Base commit:** d13b955
- **Status:** open

## Return
- **Outcome:** done (spec AC4, AC5, AC7, AC9; every named T3 test)
- **What changed:**
  - `src/github/pr.ts`: `getPr` / `mergePr` behind an injectable `GhRunner`. This is the only code that runs `gh pr merge`, and a test greps `src/` to prove it.
  - `src/gate/merge.ts`: pure `decideMerge`, `matchesDenyPath` (Bun.Glob, dotfiles, case-insensitive).
  - `src/gate/action.ts`: approve/answer gate. `src/gate/reconcile.ts`: reconcile. `src/gate/args.ts`: strict flag parser.
  - `src/commands/gate.ts` (`run`, plus `runGate(args, deps)` for tests) and `src/commands/reconcile.ts`.
  - `tests/gate/*`: 45 tests; fake `gh`, temp `MYBUDDY_STATE_DIR`, no network, no real merge.
- **Verification output:** `bun test` → 83 pass, 0 fail (38 core, 45 gate in 4 files); `bunx tsc --noEmit` clean. `getPr` also run read-only against the real merged PR #1; facts parsed correctly, zero checks gave `total: 0`.
- **Decisions made (reviewers will ask why):**
  1. **Extra gh calls.** `gh pr view` has no default branch, review threads or rename info, so `getPr` also calls `gh api graphql` (default branch, unresolved threads, paged) and `gh api --paginate --slurp repos/<r>/pulls/<n>/files`. The REST files list is used instead of `pr view --json files` because it covers more than 100 files and reports `previous_filename`, so moving a protected file away is still caught by `deny_paths`.
  2. **`mergePr` adds `--repo <owner/name>`** (the plan's command assumed a cwd inside the repo). Pinned with `--match-head-commit`, so a head change between judging and merging makes GitHub refuse.
  3. **Fail closed on unknown check buckets** (counted as pending). `skipping` counts as passed; `cancel` as failed. `no checks reported` gives `total: 0`; any other `gh pr checks` failure throws.
  4. **PR URL must be `https://github.com/<o>/<r>/pull/<n>`**; repo identity comes from gh's reply, never the caller's string. `--project` is only the audit label; policy is `resolveProject(policy, { repo: facts.repo })`.
  5. **Wrong or unknown code/alert → judged as auto** (per plan), with a `note` in the output. A resolved alert fails `verifyAlertCode`, so it cannot be replayed.
  6. **Merge runs inside one `withState`** (pause, dry-run and alert cannot change mid-decision). The state lock is held for the duration of the `gh pr merge` call (a few seconds); other writers wait. `getPr` runs before the lock.
  7. **Exit codes.** 0: merged, or dry-run `would` (nothing was refused). 2: any refusal, including `ask`. 1: errors (thrown, printed by `cli.ts`). A failed `gh pr merge` is audited `error` and rethrown.
  8. **`--human` hardening beyond the plan.** `gate approve|answer --human --alert <id>` requires the alert to exist, be unresolved, belong to `--thread`, and have `action.type` equal to the kind (`approve` / `answer`). Without this, a fooled sweep agent could pass `--human` and reset its own cap. It still enforces pause. On success the gate resolves the alert. **T4 must call the gate before resolving the alert itself**, and its approval/question alerts must carry `action: approve` / `answer`.
  9. **Dry-run `would` for merge** is decided by `decideMerge` returning only `DRY_RUN_REASON` (exported). A dry-run PR that would fail anyway is `refused`.
  10. **Reconcile** matches the plan literally (any audit entry counts, outcome and thread are not checked), because merge audit entries have no thread id. Marker ids are trimmed, `#`-stripped, truncated to 64 chars. A marker-less `[mybuddy]` message should be passed as a placeholder such as `missing`, which is unknown and so trips the pause. Empty `--markers ""` is ok.
  11. **approve/answer policy is selected by `--project` name** (no repo is available there). An unknown name gets the defaults. This is the same lenient-selection shape as the PR #1 finding, but only for reversible actions the spec already holds by prompt plus reconcile; flagging it in case you want a repo argument later.
- **Out-of-scope issues / follow-ups:**
  - Suggest tightening reconcile to require `outcome: done` (and matching thread when the entry has one), once T4 fixes how deny/relay entries are audited.
  - `gate merge` has no `--thread`, so merge audit entries carry no `threadId`; T4/prompt posts the `[mybuddy #id]` note itself.
- **GBrain:** unavailable to this session's checks; none consulted.

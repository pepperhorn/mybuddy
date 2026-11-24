# Handoff: 0006 — Exit status survives the secrets wrapper (codex → lead)

- **Date:** 2026-11-24
- **Type:** return
- **Ledger:** 0006 · **Spec:** [Thread supervisor](../specs/0001-thread-supervisor.md) · **Plan:** none (quick item)
- **Dispatch:** [Lead handoff and receiver acknowledgement](2026-11-24-0006-exit-code-in-json--lead-to-codex.md)
- **Branch:** `orch/0006-exit-code-in-json` · **Worktree:** `/home/shaun/.t3/worktrees/mybuddy/t3-e8dab055-0e089c1f93e8beb8`
- **PR:** [Draft PR #9](https://github.com/pepperhorn/mybuddy/pull/9).
- **Base commit:** `38a9080` · **Dispatch commit:** `b04b6bc` · **Implementation commit:** `2baa86723d53a5621bd5d1f2cc0c46aae666dd04`
- **Status:** closed

## Goal

Let the sweep and inbound tasks distinguish a refusal from an error when the secrets wrapper reports both as process status 1.

## Scope

- **In and owned:** `src/cli.ts`, `prompts/sweep.md`, `prompts/inbound.md`, `README.md`, tests under `tests/`, and the two task handoffs.
- **Out:** Command implementations, wrapper configuration, and updates to the scheduled tasks.

## Acceptance criteria

- [x] The CLI prints one JSON object with a numeric top-level `exit` on returned results and exceptions. Direct process statuses still match.
- [x] Both prompts use the validated JSON field and send malformed output down the existing error path. Their safety rules remain in place.
- [x] Subprocess tests cover returned statuses 0, 1, and 2, unknown commands, thrown errors, and a reserved-field collision.
- [x] README documents the stdout and process status contract.

## Verify with

```sh
bun install
bun test && bunx tsc --noEmit
git diff --check main...HEAD
git diff --stat main...HEAD
```

## Known gotchas

GBrain context: `projects/mybuddy`. The wrapper collapse was measured by the lead and recorded in the dispatch handoff. This work reproduced the distinction using an isolated local wrapper simulation.

## Open questions

None.

## Return

- **Outcome:** done
- **Commits:** `c9aefd8` acknowledges the dispatch. `2baa867` contains the implementation.
- **Verification output:**

  ```text
  Checked 7 installs across 8 packages (no changes)
  251 pass
  0 fail
  1243 expect() calls
  Ran 251 tests across 13 files.
  bunx tsc --noEmit exited 0 with no output
  git diff --check main...HEAD exited 0
  Simulated wrapper process status 1; stdout {"reason":"Position has not been reconciled","threadId":"fixture","exit":2}
  ```

- **Decisions made:** The dispatcher rejects command payloads with their own `exit` key and emits a normal CLI error. The collision regression uses an isolated command fixture so it exercises dynamic dispatch and serialization.
- **Out-of-scope issues found:** None.
- **Follow-ups:** Lead review and merge decision. Scheduled-task prompt rollout remains with the lead.
- **For GBrain (lead to promote):** Automation under `inf run` should read `buddy`'s stdout `exit` field because wrapper status 1 also covers ordinary refusals.

## Review follow-up

Both prompts now explicitly use only validated CLI JSON to choose the response to a command result. Inbound applies that rule before branching on any exit value. New prompt tests pin the JSON status rule, the malformed-output fallback, and the JSON-only decision rule. They also reject shell-status wording. [Review on PR #9](https://github.com/pepperhorn/mybuddy/pull/9#pullrequestreview-6034066870)

`CommandResult.out` now reserves `exit` through `exit?: never` and retains the runtime collision check. The output type accepts existing named payload interfaces and inline object literals. A compiler probe accepted both valid forms and rejected a numeric `exit` in both forms.

# Handoff 0032 — README and operations guide (Codex → lead)

- **Date** 2026-12-31
- **Type** Return
- **Ledger** 0032
- **Spec and plan** None
- **Branch** `orch/0032-readme`
- **Worktree** Created by T3
- **Base commit** `3cac6c2`
- **PR base** `main`
- **Port** None
- **Bulletin** `docs/handoffs/0032-notes.md` on `main`
- **Status** Closed

## Goal

Give newcomers a local quick start and a reference for policy, commands,
and safety. Keep the operator procedures in one linked guide.

## Context

[Dispatch and receiver acknowledgement](2026-12-31-0032-readme--lead-to-codex.md)

## Scope

The branch changes `README.md`, adds `docs/operations.md`, changes two file
paths in `tests/inbound/prompts.test.ts`, and records the two task handoffs.

## Verify with

```sh
MYBUDDY_STATE_DIR="$(mktemp -d)" bun run ci
git diff --check origin/main...HEAD
```

## Open questions

None.

## Return

- **Outcome** Done
- **PR** [Draft #41](https://github.com/pepperhorn/mybuddy/pull/41)
- **Commits** `3cac6c2..63d7208` through the document and test changes
- **Self-check: 3 found and fixed** — clarified successful dry-run command output,
  the verifier's state directory, and the format of the reconciliation marker list.
- **What changed** The README explains the sweep, Telegram decisions, local
  quick start, policy defaults and checked-in settings, and the ph-orch
  merge handoff. The operations guide holds setup, rollout and recovery,
  Telegram details, state and audit, and CI reporting. The two moved
  assertions still check the same text and behavior.

### Proof of done

| Criterion | Evidence |
| --- | --- |
| AC1 | Pass on `63d7208`. In a fresh local clone, `bun install` succeeded and the README's `state status` command returned `exit: 0`, `paused: false`, and `openAlerts: []` using temporary state. |
| AC2 | Pass on `63d7208`. The source references below cover the command and policy checks. On fresh temporary state, `state check-position example-thread none` returned `empty` and position `0` returned `new`, both with `exit: 0` and null checkpoints. `approvals` returned 14 zero-count days, `--days 90` returned 90 days, and `--days 91` returned JSON and process exit `1`. The verifier suite exercised the installed wrapper code with isolated passwd-home fixtures and covered exits `0`, `1`, and `2`. |
| AC3 | Pass. The section map below accounts for the old README and records corrections to the operating text. |
| AC4 | Pass. The production commands use `<project-id>`, and the guide refers to the owner by role. The handoff's prescribed grep returned no matches in either user-facing file. |
| AC5 | Pass. Reviewed the added text, commit subjects, and draft PR body for private identifiers. Both user-facing files passed the prescribed grep. |
| AC6 | Pass on `63d7208`. Checked 10 relative Markdown links and image paths against the worktree, including each target heading fragment. |

The relocation regression fixture used `b43a977` with the two candidate docs
copied in and the original test paths. In that fixture,
`bun test tests/inbound/prompts.test.ts` failed only the inbound setup and
marker-recovery assertions. On `63d7208`, the same suite plus
`tests/commands/verify.test.ts` passed all 53 tests. Local CI passed 425 tests
with clean TypeScript checks before and after the prose pass.

### Command and policy references

| Documentation | Checked against |
| --- | --- |
| CLI entry point and JSON exits | `bin/buddy`, `src/cli.ts`, and the exit-handling instructions in `prompts/sweep.md` and `prompts/inbound.md` |
| Runtime and state location, including `MYBUDDY_STATE_DIR` | `package.json`, `src/core/storage.ts`, and `src/core/state.ts` |
| `state status`, `check-position <thread> <latest\|none>`, `set-position <thread> <n>`, `pause`, `dryrun on` | `src/commands/state.ts`, `src/core/state.ts`, and `prompts/sweep.md` |
| `approvals [--days N]` with limits and count categories | `src/commands/approvals.ts` |
| `gate answer`, `gate approve`, `gate merge --thread <id>`, owner proof, dry run, and ph-orch routing | `src/commands/gate.ts`, `src/gate/action.ts`, `src/gate/merge.ts`, `src/github/pr.ts`, and `prompts/sweep.md` |
| `notify --owner-only`, `notify --text`, reminders, and quiet hours | `src/commands/notify.ts` and `src/telegram/client.ts` |
| `inbound`, reply and button handling, and supervisor commands from Telegram | `src/commands/inbound.ts`, `src/telegram/parse.ts`, and `prompts/inbound.md` |
| `alert close` with `--thread`, `--alert`, `--reason`, `--request`, and `--missing-thread`; `digest` | `src/commands/alert.ts`, `src/commands/digest.ts`, and `prompts/sweep.md` |
| `reconcile` with `--thread`, `--markers`, `--position`, or `--skip-to`; `log` flags and outcomes | `src/commands/reconcile.ts`, `src/gate/reconcile.ts`, `src/commands/log.ts`, and `src/core/audit.ts` |
| `buddy-verify --marker <marker> --thread <threadId>`, lookup location, and exits | `bin/buddy-verify`, `src/commands/verify.ts`, and `tests/commands/verify.test.ts` |
| Policy keys, modes, built-in and checked-in values, project bindings, and production merge rule | `src/core/policy.ts`, `policy.yaml`, `src/gate/action.ts`, `src/gate/merge.ts`, and `prompts/sweep.md` for cadence, digest slots, and project exclusions |
| Production setup, `inf run` prefix, Telegram config and environment variable names, webhook URL and `--remove` | `scripts/setup.ts`, `src/telegram/client.ts`, and the two task prompts |
| `bun run ci [--report]`, `bun test`, `bunx tsc --noEmit`, log retention, and status reporting | `package.json` and `scripts/ci.ts` |

### Original README section map

| Original | New location |
| --- | --- |
| Introduction | README introduction and How it works |
| Install | README Requirements and quick start and Commands, plus operations Local CI |
| Verifying a Mybuddy post | Same README heading and command |
| Policy | README Policy and current status and Safety |
| Telegram | Operations Telegram, with the approval count command in README Commands |
| Alerts handled in T3 | Operations Telegram → Alerts handled in T3 |
| Initial production setup | Operations Initial production setup |
| Rollout and recovery | Operations Rollout and recovery |
| Recover from a bad marker | Same subsection under operations Rollout and recovery |
| Limits | Same README heading and boundaries |
| State and audit | Operations State and audit |

The old instruction to use the always-on fallback described in the spec now
identifies it as a fallback design. The shipped entry point is the webhook
setup script. The claim that every tap which can no longer act gets an
already-handled receipt now also covers the stale-button receipt. The
claim that ordinary confirmations always send now describes the actual
behavior, which bypasses urgent-message deduplication and still allows a
delivery failure. Closing a new individual alert with buttons uses two
successive Telegram edits.

### Round 1

Compared the old README at `3cac6c2` sentence by sentence with the revised
README and operations guide. The section map above still applies.

| Finding | Change and evidence |
| --- | --- |
| R1a-1 | Added “What it is not.” Permission prompts go to the owner in T3, parents supervise their children, and review and CI remain the repository's responsibility. The sweep rules in `prompts/sweep.md` exclude child threads and leave permission prompts to the owner. |
| R1a-2 | Restored the thread destination of the merge note, the boundary between the sweep's T3 request check and the CLI's stored-ID check, and the scope of the digest's closure list. Checked `prompts/sweep.md`, `src/commands/inbound.ts`, `src/commands/alert.ts`, and `src/commands/digest.ts`. |
| R1a-3 | Documented button removal before the footer edit, and `edited: false` after a skipped or failed edit. Checked `appendAlertFooter` in `src/telegram/client.ts` and the edit result in `src/commands/alert.ts`. Existing Telegram tests cover the two edits, a failed footer edit, and a digest that excludes owner resolutions. |
| R1a-4 | Named `prompts/sweep.md` and `prompts/inbound.md` as the files with the deployment's `inf run` prefix. |
| R1a-5 | Defined T3 Code threads in the introduction and top-level threads in the scope passage. |
| R1a-6 | Included successful dry-run merge previews in the explanation of exit `0`, as returned by `src/commands/gate.ts`. |
| R1a-7 | The lead owns the docs index. |

The sentence audit also restored the thumbs-up receipt and made explicit
that a verified Telegram approval goes through the action's gate. The
`--owner-only` instruction now names it as a flag to add to a notification,
which also needs its alert arguments. The other changes in meaning are the
temporary state in the quick start, the generic production project
placeholder and owner label, and the corrections above for the fallback
design, receipts, confirmation delivery, and alert edits. The post verifier
and Limits sections match the old README word for word.

On the round 1 candidate, temporary-state checks for `state status`,
`state check-position`, and `approvals --days 1` returned exit `0`. All
10 relative links and image paths resolved, and the identifier scan passed.
The fixture with the original test paths still failed exactly the two moved
assertions. The prompt and Telegram suites passed 96 tests on the candidate.
Local CI passed all 425 tests with clean TypeScript checks. Production
setup evidence remains limited to the repository's code and prompts.

### Decisions made

- Kept the verifier command and Limits in the README so existing references
  and assertions still apply.
- Used a fresh local clone for the quick start and fixture state for all
  command checks. Webhook registration and live Telegram delivery belong
  to production setup.
- Spelled out that operators set the two task prompts' `inf run` prefix for
  their deployment. The shipped prompts are outside this task's scope.
- Assumptions recorded: none.

### Out-of-scope issues found

The task prompts still use deployment-specific configuration. The operating
guide tells operators where to set it on their task host.

### Follow-ups

The next review and merge remain with the lead. Production setup has its own
registration readback and owner round trip.

### For GBrain (lead to promote)

None.

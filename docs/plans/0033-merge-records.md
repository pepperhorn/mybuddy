# Plan 0033 — Merge alerts from the kit's gate records

- **Spec:** ../specs/0033-merge-records.md
- **Base:** main, after 0032 and 0035 have merged (shared files: `README.md`, `docs/operations.md`, `src/commands/notify.ts`)
- **Verification (whole item):** `bun run ci`

## Approach

Five PRs, one after the other, each safe to run live by itself. First what today's merge alerts already need: a stricter proof, and no displacement. Then the record reader with `--list`, which nothing calls yet, so it can be tried by hand on real PRs. Then the alerts, the sweep step and `supports` go live together. Then prompting, switched off. Then the digest.

One new module reads records and events, and everything else uses it. One command makes the alerts for ph-orch PRs. One function decides whether a PR and head are claimed.

## Verification risks

- **Something other than the owner's yes passes as an approval.** The check is AC4, run against `orch-gate`'s own pattern. It must fail on today's `buddy-verify`, also for an old approval whose 7 characters match two heads.
- **A yes merges.** The check is AC5 and the revert case in AC14, with a fake `gh` that records every merge call. Run `runGate` directly as well as through inbound, whose own guard would hide a broken gate. AC5 must fail when the relay-only rule is removed. The revert case must fail when the head is stored without `relay:`.
- **An alert is lost silently.** The checks are AC6, AC7 and AC10. AC7 must fail on today's displacement rule.
- **A revert pauses the supervisor.** The check is AC12 with the old `reconcile`. It must fail for a prompt entry without an action.

For AC12 and AC14, "the code from before" is one fixed baseline: the `main` commit right before T1 merges, with its `policy.yaml` and launchers. The lead records it in the item's notes. T3, T4 and T5 each run AC14 against it once, in a temporary folder, because each stores something new. The permanent tests pin the stored format.

## Tasks

### T1 — Proof of a merge approval, and alerts that stay open
- **Depends on:** 0032, 0035
- **Stands alone:** yes
- **Kind:** impl
- **Risk:** high
- **Owns:** `src/commands/gate.ts`, `src/commands/verify.ts`, `src/commands/notify.ts` (displacement only), `src/core/audit.ts`, `src/core/types.ts`, `docs/operations.md`, `README.md` ("Verifying a Mybuddy post"), `tests/gate/helpers.ts`, `tests/gate/*.test.ts`, `tests/commands/verify.test.ts`, `tests/inbound/inbound.test.ts`, `tests/telegram/telegram.test.ts`
- **Acceptance:** AC3 and AC4 for the merge alerts that exist today, and the first sentence of AC7
- **Verify:** `bun run ci`
- **Notes / gotchas:** the contract with the kit is in the item's notes. `orch-gate`'s pattern allows exactly one match, so the text must match once. Copy the pattern into the test, with its source. The shared test `SHA` has 39 characters: make it a real one of 40.

### T2 — Reading records, and `--list`
- **Depends on:** T1
- **Stands alone:** yes
- **Kind:** impl
- **Risk:** med
- **Owns:** `src/github/record.ts` (new), `src/github/pr.ts`, `src/commands/alert.ts`, `src/commands/merge-alert.ts` (new), `src/core/alerts.ts`, `src/core/state.ts`, `src/core/types.ts`, `docs/operations.md`, `tests/github/record.test.ts` (new), `tests/commands/merge-alert.test.ts` (new)
- **Acceptance:** AC2, the `--list` part of AC1, AC17
- **Verify:** `bun run ci`
- **Notes / gotchas:** fixtures come from the writer in `orch-gate` at `995b520`, with invented repo names. The time of the last completed list is a new optional field in the state file. The function that decides whether a PR and head are claimed belongs here.

### T3 — Alerts, the sweep and `supports` go live
- **Depends on:** T2
- **Stands alone:** yes
- **Kind:** impl
- **Risk:** high
- **Owns:** `src/commands/merge-alert.ts`, `src/commands/supports.ts` (new), `src/commands/alert.ts`, `src/commands/notify.ts`, `src/commands/inbound.ts`, `src/commands/gate.ts`, `src/inbound/gated.ts`, `src/gate/merge.ts`, `src/core/alerts.ts`, `src/core/types.ts`, `src/cli.ts`, `prompts/sweep.md`, `docs/operations.md`, `README.md`, and the tests of all of these
- **Acceptance:** AC1, AC3 for an alert made here (from the reply through `buddy-verify` to the kit's pattern), AC5–AC10, AC14, AC16 without prompting, AC17
- **Verify:** `bun run ci`
- **Notes / gotchas:** `prompts/sweep.md` is live as soon as the main checkout has it. `supports` reads the state file without the lock.

### T4 — Prompting a stalled lead
- **Depends on:** T3
- **Stands alone:** yes
- **Kind:** impl
- **Risk:** high
- **Owns:** `src/commands/gate.ts`, `src/gate/prompt.ts` (new), `src/github/record.ts`, `src/commands/merge-alert.ts`, `src/gate/reconcile.ts`, `src/commands/verify.ts`, `src/commands/approvals.ts`, `src/commands/digest.ts` (only to leave prompt entries out), `src/core/audit.ts`, `src/core/policy.ts`, `src/core/types.ts`, `policy.yaml`, `prompts/sweep.md`, `docs/operations.md`, `README.md`, and the tests of all of these
- **Acceptance:** AC11, AC12, AC13, AC14 again, the rest of AC16, AC17
- **Verify:** `bun run ci`
- **Notes / gotchas:** `policy.yaml` ships with `prompt_leads: false`. Only the owner turns it on. The sweep checks that the thread is the lead's, and the prompt tests pin that rule.

### T5 — Digest
- **Depends on:** T4
- **Stands alone:** yes
- **Kind:** impl
- **Risk:** med
- **Owns:** `src/commands/digest.ts`, `src/github/record.ts`, `src/commands/merge-alert.ts` (to store what the sweep saw), `src/core/state.ts`, `src/core/types.ts`, `docs/operations.md`, `README.md`, and the tests of all of these
- **Acceptance:** AC14 again, AC15, AC17
- **Verify:** `bun run ci`
- **Notes / gotchas:** keep what the sweeps saw only until the digest that reports it was sent.

AC18 is checked after each merge.

## Merge order
T1, T2, T3, T4, T5. Each waits for the one before it, because they share files.

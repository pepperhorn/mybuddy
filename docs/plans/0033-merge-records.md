# Plan 0033 — Merge alerts from the kit's gate records

- **Spec:** ../specs/0033-merge-records.md
- **Base:** main, after 0032 and 0035 have merged (shared files: `README.md`, `docs/operations.md`, `src/commands/notify.ts`)
- **Verification (whole item):** `bun run ci`

## Approach

Four PRs, one after the other, each useful and safe to run live by itself. First the proof of an approval, which today's merge alerts already need. Then the record reader, the alerts and `supports` together. Then prompting, switched off. Then the digest.

One new module reads records and events, and everything else uses it. One command makes the alerts for ph-orch PRs. One function decides whether a PR and head are claimed.

## Verification risks

- **Something other than the owner's yes passes as an approval.** The check is AC4, run against `orch-gate`'s own pattern. It must fail on today's `buddy-verify`.
- **A yes merges.** The check is AC5 and the revert case in AC14, with a fake `gh` that records every merge call. AC5 must fail when the relay-only rule is removed. The revert case must fail when the head is stored without `relay:`.
- **An alert is lost silently.** The checks are AC6, AC7 and AC10. AC7 must fail on today's displacement rule.
- **A revert pauses the supervisor.** The check is AC12 with the old `reconcile`. It must fail for a prompt entry without an action.

For AC12 and AC14, "the code from before" is `src/` at the task's base commit, put into a temporary folder by the test's author to prove the case once. The permanent tests pin the stored format.

## Tasks

### T1 — Proof of a merge approval
- **Depends on:** 0032
- **Stands alone:** yes
- **Kind:** impl
- **Risk:** high
- **Owns:** `src/commands/gate.ts` (the relay text and its audit entry), `src/commands/verify.ts`, `src/core/audit.ts`, `src/core/types.ts`, `docs/operations.md`, `README.md` ("Verifying a Mybuddy post"), `tests/commands/verify.test.ts`, `tests/gate/merge.test.ts`, `tests/inbound/inbound.test.ts` (only text assertions)
- **Acceptance:** AC3 and AC4, for the merge alerts that exist today
- **Verify:** `bun run ci`
- **Notes / gotchas:** store `merge: {repo, pr, sha}` in the audit entry as an optional field, and don't parse it back from the text. Entries from before this change have no field, and stay valid as they are today. `orch-gate`'s pattern allows exactly one match, so the text must match once. Copy the pattern into the test with a comment that names its source.

### T2 — Records, alerts and `supports`
- **Depends on:** T1, 0035
- **Stands alone:** yes
- **Kind:** impl
- **Risk:** high
- **Owns:** `src/github/record.ts` (new), `src/github/pr.ts`, `src/commands/alert.ts`, `src/commands/merge-alert.ts` (new), `src/commands/supports.ts` (new), `src/commands/notify.ts`, `src/commands/inbound.ts`, `src/commands/gate.ts`, `src/gate/merge.ts`, `src/core/alerts.ts`, `src/core/state.ts`, `src/core/types.ts`, `src/cli.ts`, `prompts/sweep.md`, `docs/operations.md`, `README.md`, and the tests of all of these
- **Acceptance:** AC1, AC2, AC5–AC10, AC14, AC16 without prompting, AC17
- **Verify:** `bun run ci`
- **Notes / gotchas:** fixtures come from the writer in `orch-gate` at `995b520`, with invented repo names. `prompts/sweep.md` is live as soon as the main checkout has it. `supports` reads the state file without the lock, and the time of the last completed list is a new optional field there.

### T3 — Prompting a stalled lead
- **Depends on:** T2
- **Stands alone:** yes
- **Kind:** impl
- **Risk:** high
- **Owns:** `src/commands/gate.ts`, `src/gate/prompt.ts` (new), `src/github/record.ts`, `src/commands/merge-alert.ts`, `src/gate/reconcile.ts`, `src/commands/verify.ts`, `src/commands/approvals.ts`, `src/commands/digest.ts` (only to leave prompt entries out), `src/core/audit.ts`, `src/core/policy.ts`, `src/core/types.ts`, `policy.yaml`, `prompts/sweep.md`, `docs/operations.md`, `README.md`, and the tests of all of these
- **Acceptance:** AC11, AC12, AC13, the rest of AC16, AC17
- **Verify:** `bun run ci`
- **Notes / gotchas:** `policy.yaml` ships with `prompt_leads: false`. Only the owner turns it on.

### T4 — Digest
- **Depends on:** T3
- **Stands alone:** yes
- **Kind:** impl
- **Risk:** med
- **Owns:** `src/commands/digest.ts`, `src/github/record.ts`, `src/commands/merge-alert.ts` (to store what the sweep saw), `src/core/state.ts`, `src/core/types.ts`, `docs/operations.md`, `README.md`, and the tests of all of these
- **Acceptance:** AC15, AC17
- **Verify:** `bun run ci`
- **Notes / gotchas:** keep what the sweeps saw only until the digest that reports it was sent.

AC18 is checked after each merge.

## Merge order
T1, T2, T3, T4. Each waits for the one before it, because they share files.

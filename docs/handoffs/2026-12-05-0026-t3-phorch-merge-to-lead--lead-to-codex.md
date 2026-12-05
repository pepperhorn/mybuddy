# Handoff: 0026-t3 — In ph-orch repos, merges go to the lead (lead → codex)

- **Date:** 2026-12-05
- **Type:** dispatch
- **Ledger:** 0026-t3 · **Spec:** docs/specs/0026-relay-trust.md (fix C) · **Plan:** docs/plans/0026-relay-trust.md (T3)
- **Branch:** orch/0026-t3-phorch-merge-to-lead · **Worktree:** created by T3
- **PR:** —
- **Base commit:** 8a9a11e (your worktree starts from the docs commit made on top of it)
- **Port (if running a server):** none
- **Status:** closed

## Goal
17 of 18 owner-approved merges failed with "pull request is a draft" (`src/gate/merge.ts:32`). ph-orch leads keep PRs as drafts until their own merge step, so Mybuddy can never merge them. In a repo with `.ph-orch.json` on its default branch, Mybuddy must hand Shaun's merge approval to the lead as a verifiable relay instead of calling `gh pr merge`.

## Files you own
- `src/commands/gate.ts`, `src/gate/**`, `src/inbound/**`, `src/github/**`
- `src/core/audit.ts`: only to replace the `AsyncLocalStorage` approval-decision context (see AC5)
- `src/commands/inbound.ts`: only the merge branch of `gatedDecision` and the go_ahead decision text (AC5, AC6)
- `prompts/sweep.md`: the merge-alert section only
- `tests/gate/**`, `tests/github/**`, `tests/inbound/**`
- your handoff files for key 0026-t3

T2 runs in parallel and only adds `src/commands/verify.ts`, its test and a README section. Don't touch those.

## Acceptance criteria
1. **Detection.** The gate detects a ph-orch repo by reading `.ph-orch.json` on the PR repo's default branch through the GitHub contents API, cached per process.
   - A 404 means not ph-orch.
   - Any other failure refuses the merge with a clear reason; never fall through to `gh pr merge`.
2. **ph-orch merge on an owner-proven yes.**
   - The gate never calls `gh pr merge`. It still checks that the PR is open and the head equals the alert's `headSha`; a draft is allowed here.
   - It writes an owner-proven audit entry: action `merge` or `approve` (your choice), `ownerProven: true`, `alertId`, and `decision` set to the exact posted text.
   - Inbound posts the result to the thread with that entry's marker, as:
     `Shaun approves merging PR #<n> at head <sha7> (alert #<id>). Run your own merge gates; this is not a merge.`
   - The alert resolves, and the Telegram reply says the approval was passed to the lead.
3. **Auto merges.** For ph-orch repos, `merge:auto` is refused with reason "ph-orch repo: the lead merges", with no API merge call.
4. **Other repos.** Non-ph-orch repos keep today's merge path unchanged. Tests show both paths.
5. **Reviewer follow-ups from PR #29** (pullrequestreview-6200467550):
   - Pass the approval decision text into the gate's audit entry explicitly, as a parameter, replacing the `AsyncLocalStorage` context in `src/core/audit.ts` (`withApprovalDecision`).
   - Run the go_ahead recommendation through `singleLine`, because an approve alert can carry a recommendation of up to 1,500 characters over several lines.
6. **Sweep prompt.**
   - Don't send a merge alert for a draft PR in a ph-orch repo unless the thread itself asks Shaun to approve the merge.
   - In that case, send a merge alert, so the yes becomes the relay in AC2.
   - Keep every `buddy` invocation accepted by the code; the prompt test checks this.
7. Owner proof is unchanged: proven reply or alert code, markers minted only by the authorising audit entry, no codes in text. Dry run still blocks the relay exactly as it blocks a merge today; say in the return handoff what you chose.
8. Under 300 changed lines if you can. `bun run ci` passes.

## Verify with
```sh
bun install
bun run ci
```

## Known gotchas / decisions already made
- Never call the real GitHub merge, Telegram or T3 in tests; stub them as the existing gate tests do.
- The audit fields `alertId`, `decision` and `ownerProven` came in PR #29; T2's `buddy verify` will require `ownerProven: true`.
- After pushing, run `bun run ci --report`.
- GBrain: `projects/mybuddy`.

## Receiver ack

I’ll route owner-proven merge approvals for ph-orch repos to the lead, with the exact decision in the gate audit. Auto-merge will refuse, dry run will block the relay, and non-ph-orch repos will keep their current merge checks. I'll update the sweep guidance and keep changes within the files listed above. No open questions.

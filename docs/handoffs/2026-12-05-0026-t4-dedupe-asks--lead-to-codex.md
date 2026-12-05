# Handoff: 0026-t4 — Deduplicate repeat asks (lead → codex)

- **Date:** 2026-12-05
- **Type:** dispatch
- **Ledger:** 0026-t4 · **Spec:** docs/specs/0026-relay-trust.md (fix E) · **Plan:** docs/plans/0026-relay-trust.md (T4)
- **Branch:** orch/0026-t4-dedupe-asks · **Worktree:** created by T3
- **PR:** —
- **Base commit:** 8f64c4f (your worktree starts from the docs commit made on top of it)
- **Port (if running a server):** none
- **Status:** closed

## Goal
Leads were sent the same question again and again: merge 28 three times, two npm posts in drumlet, and six posts that only repeated the lead's own question back to it. Mybuddy must not alert again or relay again for a question that is already open for that thread. This task also takes three small review follow-ups from PRs #29 and #31.

## Files you own
- `src/commands/notify.ts`
- `prompts/sweep.md`: the dedupe rule and the ph-orch merge-alert rule only
- `src/commands/inbound.ts`: only the Telegram reply string for a refused ph-orch relay (item 4)
- `tests/commands/notify*.test.ts`, `tests/telegram/**`, plus the prompt test if it checks the sweep prompt
- your handoff files for key 0026-t4

T2 (PR #30) is in a fix round and owns `src/commands/verify.ts`, `bin/**` and a README section. Don't touch those.

## Acceptance criteria
1. **AC8 — dedupe.** When the thread already has an open or snoozed alert for the same pending request id (`action.type === "answer"` with the same `requestId`), `buddy notify` sends nothing new and returns that alert's id. It does this even when the fingerprint differs. Matching by fingerprint keeps working as it does today. Reminders still follow `reminderDue` only. Tests cover a same request with a different fingerprint, a same fingerprint, and a snoozed alert.
2. **Sweep prompt.** Tell the sweep:
   - Don't alert for a question the thread itself has already put to Shaun, unless it is a pending T3 request; that path is already handled by answer alerts.
   - Never rephrase the lead's own question into an attention alert that would only repeat it back.
   - Reuse the same fingerprint for the same ask across sweeps.
3. **Review follow-up, PR #31 (pullrequestreview-6200562713, item 1).** The sweep's ph-orch rule should send a merge alert only when the thread asks Shaun to approve that merge. It must not send one for every non-draft ph-orch PR.
4. **Review follow-up, PR #31 item 3.** A refused ph-orch relay replies on Telegram with wording about passing the approval to the lead, not "Merge did not complete…".
5. **Review follow-up, PR #29 (pullrequestreview-6200467550, item 3).** Add a test where an alert switches between relayable and owner-only on the same fingerprint, in both directions.
6. Owner proof and the gates are unchanged. `bun run ci` passes. Keep it under 300 changed lines.

## Verify with
```sh
bun install
bun run ci
```

## Known gotchas / decisions already made
- Never send real Telegram messages. Tests stub `send` and run in temporary state folders.
- The existing fingerprint dedupe and supersede logic is in `notifyAlert` (`src/commands/notify.ts`, around lines 165–200). An owner-only notice replaces a relayable alert with the same fingerprint (PR #29).
- After pushing, run `bun run ci --report`.
- GBrain: `projects/mybuddy`.

## Receiver ack
I’ll reuse the open or snoozed alert for the same pending T3 request on the same thread, even if the fingerprint changes. Fingerprint matching and reminder timing stay in place. I’ll update the two sweep rules and the refused ph-orch relay wording, and test both directions of the owner-only transition. I won’t change owner proof, gates, or T2 files. No open questions.

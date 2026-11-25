# Handoff: 0013 — [quick] The digest lists alerts the sweep closed, and snoozed alerts can be closed (lead → codex)

- **Date:** 2026-11-25
- **Type:** quick
- **Ledger:** 0013 · **Spec:** docs/specs/0001-thread-supervisor.md ("Inbound" → "Alerts handled outside Telegram") · **Plan:** none
- **Branch:** orch/0013-digest-lists-closures · **Worktree:** created by T3
- **PR:** —
- **Base commit:** 2091369 (your worktree starts from the docs commit made on top of it)
- **Port (if running a server):** none
- **Status:** closed

## Goal
Item 0012 (PR #15, merged at 2091369) added `buddy alert close`. Its review (https://github.com/pepperhorn/mybuddy/pull/15#pullrequestreview-6054123112) found that a misled sweep can close an alert the owner still needs, and the owner sees nothing when the message was not edited, because closures are not in the digest. Shaun approved the merge on condition that closures are listed in the digest. Do that, and fix the snoozed-alert gap from the same review.

## Files you own
- `src/commands/digest.ts`, `src/commands/alert.ts`, `src/commands/state.ts`
- `src/core/**` only if the digest cannot find closures from the audit log as it stands; keep old state and audit files readable
- tests for the above, `README.md` (digest and alert-close paragraphs)
- your handoff files for key 0013

Do not touch the gates, inbound, `src/telegram/**`, the prompts, or `policy.yaml`. Stop and report if one must change.

## Acceptance criteria
1. `buddy digest` includes a section listing every alert closed by `buddy alert close` since the last digest: alert id, project, title, reason in plain words, and whether the Telegram message was edited. It uses the same cursor as the rest of the digest so a closure is listed once. Closures by an owner reply or tap are not in this section.
2. When there are no such closures the section is omitted. A digest whose only content is closures is still sent.
3. The section is bounded: at most 20 lines, then "and N more", and the whole digest stays within Telegram's 4096-character limit as it does today.
4. No alert code or hash in the digest.
5. A snoozed alert can be closed by `buddy alert close` under the same reason checks as an open one (`src/commands/alert.ts:97`, `src/commands/state.ts:17`), appears in the open-alert listing the sweep reads, and gets no reminder after closing.
6. Under 250 changed lines including handoffs. Existing tests pass unmodified apart from digest snapshots that gain the section.

## Verify with
```sh
bun install
bun test && bunx tsc --noEmit
```

## Known gotchas / decisions already made
- Never send or edit real Telegram messages; set `MYBUDDY_STATE_DIR` to a temp dir for manual runs.
- GBrain: `projects/mybuddy`.

## Receiver ack

Acknowledged. I will use the digest cursor to surface sweep closures with their reason and edit outcome, and let the sweep list and close snoozed alerts under the existing checks. I will keep verification isolated from live Telegram and real state. No open questions.

# Handoff: 0012 — Telegram alerts are updated when the owner handles them in T3 (lead → codex)

- **Date:** 2026-11-25
- **Type:** single task
- **Ledger:** 0012 · **Spec:** docs/specs/0001-thread-supervisor.md ("Inbound" → "Alerts handled outside Telegram") · **Plan:** none; this handoff is the plan
- **Branch:** orch/0012-close-handled-alerts · **Worktree:** created by T3
- **PR:** —
- **Base commit:** 5d20cc3 (your worktree starts from the docs commit made on top of it)
- **Port (if running a server):** none
- **Status:** closed

## Goal
When Shaun approves, merges or answers directly in T3, the Telegram alert for it stays open: it keeps its buttons, gets a reminder, and clutters `/status`. On 2026-11-25 the state file held 20 open alerts, most already dealt with. Implement the spec section named above: the sweep closes such alerts through a new resolve-only `buddy` command, which edits the Telegram message in place and removes its buttons.

## Scope
In: a resolve-only CLI command; an `editMessageText` call in the Telegram client; the sweep prompt step that uses it; a way for the sweep to see a thread's open alerts; tests; README.
Out: any change to proof, the gates' approval logic, inbound's handling of replies and taps, or policy. No new Telegram messages for a closed alert.

## Files you own
- `src/cli.ts` (register the command), `src/commands/**` except `src/commands/gate.ts` and `src/commands/inbound.ts`
- `src/telegram/client.ts`
- `src/core/alerts.ts`, `src/core/state.ts`, `src/core/types.ts`: only to record why and when an alert was closed, and to keep the text needed to rebuild the edited message if it is not already stored. Keep old state files readable.
- `prompts/sweep.md` and the prompt tests
- tests for the above, `README.md`
- your handoff files for key 0012

Do not touch `src/commands/gate.ts`, `src/gate/**`, `src/commands/inbound.ts`, `src/inbound/**`, or `policy.yaml`. Stop and report if one must change.

## Acceptance criteria
1. A new command (suggested: `buddy alert close --thread <threadId> [--alert <id>] --reason <handled|merged|closed|superseded|answered>`) marks the matching open alerts resolved, records the reason and time in state, writes one audit entry per alert, and returns JSON with `exit`. With no `--alert` it closes every open alert for that thread whose reason check passes. It cannot approve, merge, answer, relay, mint a marker, reset the action cap, or change any flag; `humanSpoke` is not called.
2. `--reason merged` and `--reason closed` are accepted for a merge alert only after the command itself confirms with GitHub (existing `src/github/**` helpers) that the alert's PR is merged or closed; otherwise exit 2 and the alert stays open. `superseded` is accepted for a merge alert only when the PR's current head differs from the alert's stored head.
3. For each closed alert that has a `telegramMessageId`, the message is edited in place: original alert text kept, a last line added ("✅ Merged", "✅ Closed", "✅ Handled in T3", "✅ Answered in T3", "✅ Replaced by a newer alert") with the time in the policy's timezone handling used elsewhere, and the inline keyboard removed. The alert code must not be lost from or added to anything other than the message itself; never print it. If the original text is not stored, design the smallest change that makes this possible for alerts sent from now on, and for older alerts just remove the keyboard. A failed edit is reported in the output (`edited: false`) and is not an error.
4. Quiet-hours batch messages are not edited (several alerts share one message); those alerts are still resolved in state.
5. A closed alert gets no reminder, does not appear as open in `/status` or the digest's open list, and a later tap or reply on it is treated as any resolved alert is today (existing inbound tests for resolved alerts still pass unmodified).
6. The sweep can learn a thread's open alerts from `buddy` output (extend `buddy state check-position` or `buddy state status`; ids, kind, action type, PR URL and head, request id, sent time; never the code or its hash). `prompts/sweep.md` gains a step, after reconciliation and before choosing a disposition, that closes alerts for the thread when: the PR is merged or closed; the PR head moved; the pending request named by the alert is no longer pending; or a user-role message that does not start with `[mybuddy #` appears in the thread after the alert was sent. It must also run for threads whose position is unchanged or that have left the listing (settled, snoozed), using the open-alert list as the starting point, so stale alerts do not wait for new activity. Existing safety rules in the prompt are not weakened.
7. Dry run does not block closing (closing is bookkeeping, not an automatic action on a thread). A paused supervisor does block it, as it blocks the sweep.
8. README documents the command and the behaviour. Tests cover each reason, the GitHub checks, the edit payload, the failed edit, the batch case, and old state files.

## Verify with
```sh
bun install
bun test && bunx tsc --noEmit
```

## Known gotchas / decisions already made
- `inf run` flattens non-zero exit codes to 1; callers read the JSON `exit` field (item 0006).
- Telegram `editMessageText` needs the full new text and `reply_markup` to keep or drop the keyboard: https://core.telegram.org/bots/api#editmessagetext
- Never send real Telegram messages or run `scripts/setup.ts` from tests or by hand.
- GBrain: `projects/mybuddy`.

## Receiver ack
- Codex, 2026-11-25: I will add a resolve-only CLI command and sweep step for alerts handled outside Telegram. Merge, close and changed-head claims will be checked against GitHub. Closing will record state and audit, then edit an individual Telegram message without sending a new one. The gates, proof, inbound, policy and live systems are out of scope. I will use fixture tests only.
- GBrain: `projects/mybuddy` confirms the supervisor architecture and T3's distinction between pending questions and permission prompts. The current spec and dispatch brief govern this task. No open questions.

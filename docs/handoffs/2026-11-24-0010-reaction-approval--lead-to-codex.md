# Handoff: 0010 — One-tap Approve / Decline buttons on Telegram alerts (lead → codex), round 2

- **Date:** 2026-11-24
- **Type:** quick (owner decision recorded in the spec; changes the owner-authenticated path, so the merge waits on Shaun)
- **Ledger:** 0010 · **Spec:** docs/specs/0001-thread-supervisor.md ("Inbound" → "One-tap buttons") · **Plan:** none
- **Branch:** orch/0010-reaction-approval (keep it) · **Worktree:** yours from round 1
- **PR:** https://github.com/pepperhorn/mybuddy/pull/13 (keep it; retitle it)
- **Base commit:** merge `origin/main` into your branch first; this file on main replaces the round-1 brief
- **Port (if running a server):** none
- **Status:** closed

## Goal
Round 1 stopped correctly: a reaction cannot supply the alert code the gates verify. Shaun then chose buttons instead of reactions. Reactions are dropped. Implement the spec's "One-tap buttons" section; it is the contract. The gates stay untouched, because a `callback_query` update includes the whole alert message (code included), so a tap can go down the existing proven-reply path.

Telegram shapes: [InlineKeyboardMarkup](https://core.telegram.org/bots/api#inlinekeyboardmarkup) on `sendMessage` (`reply_markup`), [CallbackQuery](https://core.telegram.org/bots/api#callbackquery) `{ id, from: {id}, message: { message_id, chat: {id}, text, … }, data }`, [answerCallbackQuery](https://core.telegram.org/bots/api#answercallbackquery), [editMessageReplyMarkup](https://core.telegram.org/bots/api#editmessagereplymarkup).

## Files you own
- `src/telegram/client.ts`, `src/telegram/parse.ts`
- `src/commands/inbound.ts`, `src/inbound/**`
- `src/commands/notify.ts` (attaching the keyboard to single alerts only)
- `scripts/setup.ts` (allowed updates only)
- tests under `tests/telegram/**`, `tests/inbound/**`, the notify tests, any test of `scripts/setup.ts`
- `prompts/inbound.md` and its prompt test, only where a sentence is now false or step 4 would double-send
- `README.md`: "Telegram" section and the setup steps that name allowed updates
- your handoff files for key 0010

Do not touch the gates (`src/commands/gate.ts`, `src/gate/**`), `src/core/**`, or `policy.yaml`. If one must change, stop and report, as you did in round 1.

## Acceptance criteria
1. A single alert is sent with an inline keyboard: Approve (callback data for yes) only when a proven `y` would act on that alert; Decline (callback data for no) always. The callback data contains only the verb. Batches, reminders, digests, status messages and `--text` notices have no keyboard.
2. A `callback_query` from the configured owner, in the configured chat, on an open, not-held alert's own message, behaves exactly like a proven `y` or `n` reply to that message: it goes through the same code path (same proof check against the code in the message text, same gate calls with the alert's stored head for merges, same `next`, same marker source, same audit shape, `humanSpoke`). Cover merge, approve, answer, and a thread attention alert with a recommendation, plus Decline on each kind.
3. `buddy inbound` answers every callback query it receives (so the button stops spinning), with short text. If answering fails, the action still proceeds and the failure is noted in the output; never exit 1 for that alone.
4. Wrong `from.id` or chat id, missing `message` (too old), callback data that is not one of the two verbs, a message that is not an alert, a resolved or held alert, or a code that does not verify: no action, exit 0 or the existing refusal exit for an unproven yes, `next.type: "none"`, and the callback is answered ("Already handled" for a resolved alert). A second tap after the first resolved the alert does nothing.
5. When an alert is resolved (by a tap, a reply, or the sweep), its keyboard is removed where the code already has the message id; a failure to remove it is not an error.
6. The owner still gets the same confirmation text as for a reply. Check `prompts/inbound.md` step 4 so the confirmation is sent once, not twice.
7. `scripts/setup.ts` registers `allowed_updates: ["message", "callback_query"]` and its read-back check requires exactly those two.
8. Existing message handling is unchanged; existing tests pass unmodified apart from assertions on the `sendMessage` payload and the setup allowed updates.
9. No alert code in any output, log, callback data or callback answer. README says the buttons exist, where they do not appear, and that reactions do nothing.

## Verify with
```sh
bun install
bun test && bunx tsc --noEmit
```

## Known gotchas / decisions already made
- Shaun chose buttons over reactions on 2026-11-24 after your round-1 finding.
- Do not re-register the webhook or change any T3 task. The lead does that after merge.
- Your round-1 note stands and applies here too: test a tap that goes stale while the gate reads GitHub.
- GBrain: `projects/mybuddy`.

## Receiver ack

Accepted. The inline Approve and Decline buttons will carry only their verbs.
I’ll bind each callback to the stored alert message and reuse the verified
reply path, including the original-head merge check. Callback acknowledgement
and keyboard removal will be best effort. I’ll verify with local fixtures and
update draft PR #13. Go-live belongs to the lead. No open questions.

# Handoff: 0010 — Tapped 👍 / 👎 reactions on an alert count as yes and no (lead → codex)

- **Date:** 2026-11-24
- **Type:** quick (owner decision recorded in the spec; changes the owner-authenticated path, so the merge waits on Shaun)
- **Ledger:** 0010 · **Spec:** docs/specs/0001-thread-supervisor.md ("Inbound" → "Reactions") · **Plan:** none
- **Branch:** orch/0010-reaction-approval · **Worktree:** created by T3
- **PR:** —
- **Base commit:** 579074e (your worktree starts from the docs commit made on top of it)
- **Port (if running a server):** none
- **Status:** open

## Goal
Make `buddy inbound` accept a Telegram `message_reaction` update as a yes or no for the alert it was tapped on, exactly as the spec's "Reactions" section describes. Read that section first; it is the contract. Today `buddy inbound` only understands `message` updates (`src/telegram/parse.ts`, `src/commands/inbound.ts`).

Telegram's shape ([Bot API: MessageReactionUpdated](https://core.telegram.org/bots/api#messagereactionupdated)): `{ update_id, message_reaction: { chat: {id,…}, message_id, user?: {id,…}, actor_chat?, date, old_reaction: ReactionType[], new_reaction: ReactionType[] } }`, with emoji reactions as `{ type: "emoji", emoji: "👍" }`.

## Files you own
- `src/telegram/parse.ts`, `src/commands/inbound.ts`, `src/inbound/**`
- `scripts/setup.ts` (allowed updates only)
- `tests/telegram/**`, `tests/inbound/**`, any test of `scripts/setup.ts`
- `prompts/inbound.md` and its prompt test, only if a sentence is now false (for example one that says the update is a message)
- `README.md`: "Telegram" section, and the setup steps that name allowed updates or filters
- your handoff files for key 0010

Do not touch the gates, `src/core/**` (stop and report if you believe a type must change), or `policy.yaml`.

## Acceptance criteria
1. A `message_reaction` update from the configured owner in the configured chat, whose `new_reaction` contains 👍 (U+1F44D) that `old_reaction` did not, on a message whose `message_id` equals the `telegramMessageId` of exactly one open, not-held alert, behaves exactly like a proven `y` reply to that alert: same gate calls, same `next`, same marker source, same audit record shape (say in the audit entry that it came from a reaction), `humanSpoke`, same reply text. Cover merge, approve, answer, and a thread attention alert with a recommendation.
2. The same with 👎 (U+1F44E) behaves like a proven `n`.
3. Wrong `user.id` or `chat.id`, missing `user` (anonymous or `actor_chat`), a non-emoji reaction type, any other emoji, both 👍 and 👎 newly present, a reaction that was already in `old_reaction`, or an empty `new_reaction` (removal): no action, exit 0, `next.type: "none"`, empty `reply`, one audit entry. Never exit 1 for these.
4. `message_id` matching no alert, a resolved or held alert, a quiet-hours batch message (several alerts share the id), or a status message: no action, as in 3.
5. A second 👍 on an alert the first one resolved does nothing (alert is no longer open).
6. A reaction never resets or bypasses anything a proven reply would not: merges still go through `gate merge` with the alert's stored head.
7. `scripts/setup.ts` registers `allowed_updates: ["message", "message_reaction"]` and its read-back check requires exactly those two.
8. Existing message handling is unchanged; all existing tests pass unmodified apart from the setup allowed-updates assertions.
9. No alert code appears in any output. README states that tapping 👍 or 👎 on an alert works, what it does not work on (batches, status messages), and that it is weaker proof than a reply.

## Verify with
```sh
bun install
bun test && bunx tsc --noEmit
```

## Known gotchas / decisions already made
- Shaun chose "tapped reaction, including merges" on 2026-11-24, knowing it is weaker proof.
- Do not re-register the webhook or change any T3 task. The lead does that after merge.
- Skin-tone variants do not exist for reactions; match the two code points exactly.
- GBrain: nothing specific used.

## Receiver ack

Accepted. I’ll route an authenticated, newly added 👍 or 👎 on a single open,
unheld alert through the proven-reply path, including the stored-head merge
check. Ignored reactions will be audited and silent. I’ll update the webhook
registration and read-back expectations, test locally, and open a draft PR.
Go-live belongs to the lead. No open questions.

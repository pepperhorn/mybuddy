# Handoff: 0007 — Telegram replies: clearer wording, Y on an attention alert sends its recommendation (lead → codex)

- **Date:** 2026-11-24
- **Type:** quick
- **Ledger:** 0007 · **Spec:** docs/specs/0001-thread-supervisor.md · **Plan:** none
- **Branch:** orch/0007-telegram-reply-wording · **Worktree:** created by T3
- **PR:**
- **Base commit:** 7d70174 (your worktree starts from the docs commit made on top of it)
- **Port (if running a server):** none
- **Status:** closed

## Goal
Shaun decided two changes to how `buddy inbound` handles his Telegram replies (2026-11-24):

1. **Plain message with no Telegram reply attached.** Replies stay reply-only (no change to which messages are accepted, no change to proof). Only the wording changes. Today `src/commands/inbound.ts:96` answers "Which alert is this for? Use #alert-id before your reply." That is misleading: `#id y` without a reply cannot approve an action either. New wording must tell him to reply to the alert message itself (swipe or long-press the alert, then Reply) with y, n or text, followed by the existing alert list. When no alerts are open, say so without the reply instruction.
2. **`y` as a reply to an alert whose action type is `none` (attention alerts).** Today it answers "Alert #id has no action to approve." and does nothing (`src/commands/inbound.ts:117-119`). New behaviour, only when the reply is proven (carries the alert's ref code, as today's `proven`) and the alert has a non-empty `recommendation` that contains no alert code after `redactCode`: record it in the audit log as an owner relay (same `record(..., "relay")` path the `relay` verb uses, so a marker is minted the same way), call `humanSpoke`, mark the alert `resolved`, and return `next: { type: "relay", threadId, marker, text: <the recommendation> }` with a reply such as "Sending the recommendation for #id to the thread." Not proven → the existing `replyToAlert` refusal (exit 2). No recommendation → reply telling him to answer with the text to send to the thread; nothing is posted. Status-thread alerts (`threadId === statusThread`) keep today's behaviour.
3. **`n` as a reply to an alert whose action type is `none`.** Resolve the alert and reply "Dismissed #id." with `next: { type: "none" }`. Do not post the "declined the proposed action" note to the thread, because nothing was proposed. `n` on alerts with an action keeps today's behaviour.

## Files you own
- `src/commands/inbound.ts`
- `tests/inbound/inbound.test.ts`
- your handoff files for key 0007

Do not touch `README.md`, `prompts/**`, `tests/inbound/prompts.test.ts` or `src/cli.ts`: item 0006 (branch `orch/0006-exit-code-in-json`) is changing them in parallel. `prompts/inbound.md` already handles `next.type: "relay"`, so no prompt change should be needed. If the README lines about replying to alerts need new wording, write the exact replacement text in your return handoff under Follow-ups and leave the file alone. Do not touch `src/telegram/parse.ts`, the gates, or `src/core/**` either. If you believe one must change, stop and say so in the return handoff.

## Acceptance criteria
- [ ] A plain `y` with no reply and open alerts returns the new reply-to-the-alert wording plus the alert list; exit 0, `next.type: "none"`; audit entry unchanged in shape
- [ ] A proven `y` reply to a thread alert with action `none` and a recommendation returns `next.type: "relay"` with the recommendation as `text` and a marker, resolves the alert, and writes an audit entry that `buddy reconcile` accepts for that marker (add a test that reconciles it)
- [ ] The same `y` without proof is refused with exit 2 and posts nothing
- [ ] The same `y` on an alert with no recommendation posts nothing and asks for the text to send
- [ ] `n` on an action-`none` thread alert resolves it, returns `next.type: "none"`, reply "Dismissed #id."
- [ ] `y` / `n` on merge, approve and answer alerts behave exactly as before (existing tests still pass unchanged, apart from the two assertions on the old strings at tests/inbound/inbound.test.ts:167 and :260)
- [ ] No alert code appears in any reply or relayed text

## Verify with
```bash
bun install && bun test && bunx tsc --noEmit
```

## Known gotchas / decisions already made
- Evidence: inbound runs of 2026-11-24 05:01–05:04 UTC. Two plain "Y" messages (no `reply_to_message`) got the #alert-id question; a proven reply "Y" to attention alert #a8rx got "no action to approve".
- Markers must come from the audit entry of the authorising record, as the `relay` verb does today. Never mint one another way.
- GBrain: searched "mybuddy telegram alert reply"; nothing specific used.
- Decisions 1–3 are Shaun's, given in the "Mybuddy sweep" thread on 2026-11-24 and relayed to the lead (ledger S18).

## Receiver ack

I’ll keep Telegram replies tied to the alert message and update the fallback wording to explain how to reply. A proven Y on a thread attention alert will send its eligible recommendation through the existing audited relay path and resolve the alert. An N on a thread attention alert will dismiss it without a thread post. I’ll verify the relay marker with reconcile and cover proof, missing recommendations, and code redaction in the inbound tests. The inbound command, its tests, and the two handoffs are the implementation scope. No open questions.

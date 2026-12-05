# Handoff: 0026-t1 — Relays state Shaun's decision; owner-only alerts (lead → codex)

- **Date:** 2026-12-05
- **Type:** dispatch
- **Ledger:** 0026-t1 · **Spec:** docs/specs/0026-relay-trust.md · **Plan:** docs/plans/0026-relay-trust.md (T1)
- **Branch:** orch/0026-t1-relay-decision-text · **Worktree:** created by T3
- **PR:** —
- **Base commit:** ea4528f (your worktree starts from the docs commit made on top of it)
- **Port (if running a server):** none
- **Status:** closed

## Goal

Fixes A and D of the spec.

- **A.** Every thread post Mybuddy makes for an owner decision reads as Shaun's decision and names what was decided.
- **A (sweep side).** The sweep writes `--recommend` as the instruction to the thread in Shaun's voice, not as advice to Shaun.
- **D.** Alerts for things only Shaun can do have no Approve button and no `y` relay.

Read the spec's Problem section for the evidence. The core of it: leads refused 13 of 24 posts because the text was the sweep's advice to Shaun ("Reply 'merge 28' in the thread…"), or because it named nothing ("Shaun approved the proposed work.").

## Files you own

- `src/commands/inbound.ts`, `src/commands/notify.ts`, `src/core/types.ts`, `src/core/audit.ts`
- `src/telegram/**`
- `prompts/inbound.md`, `prompts/sweep.md`
- tests for all of the above (`tests/commands/**`, `tests/telegram/**`, `tests/core/**`)
- `README.md`: the relay wording and owner-only alert paragraphs only
- your own handoff files for key 0026-t1

Don't touch the gates (`src/commands/gate.ts`, `src/gate/**`, `src/inbound/**`) or the merge path. T3 of the plan owns those. If the merge note text in `gatedDecision` must change to use your text builder, keep that change to the one line and say so in your return handoff.

## Acceptance criteria

1. **AC1 — relay text.** A `y` relay on an attention alert posts:
   `Shaun decided via Telegram (alert #<id>, "<title>"): <recommendation>`
   The CLI returns the full text in `next.text`, so the prompt only prefixes the marker. A test pins the format.
2. **AC2 — approvals name what was approved.** `go_ahead` carries text naming the alert id, title, ask and recommendation, e.g.:
   `Shaun approved via Telegram (alert #<id>, "<title>"): <ask> → <recommendation>`
   - `prompts/inbound.md` posts the returned text.
   - "Shaun approved the proposed work." appears nowhere.
   - Relayed owner replies (verb `relay`) and denials name the alert too, e.g.:
     - `Shaun replied via Telegram (alert #<id>, "<title>"): <text>`
     - `Shaun declined via Telegram (alert #<id>, "<title>").`
3. **AC3 — sweep wording.** `prompts/sweep.md` tells the sweep:
   - Write every `--recommend` on an attention, approval or question alert as the instruction the thread will receive in Shaun's voice. Give a wrong and a right example, e.g. wrong "Reply 'merge 28' in the thread if you're happy", right "Merge PR #28 at head abc1234."
   - When it can't phrase it that way, send a question alert, which is answered in words.
   The prompt test still checks that every `buddy` invocation is accepted by the code.
4. **AC4 — audit records the decision.** The audit entry that authorises a relay, deny or go_ahead stores the exact decision text that will be posted, in a new optional field such as `decision`. That way T2's `buddy verify` can return it without reading Telegram.
   - The answer path and the gate's entries are T3's. Leave them, but make the field available on `AuditEntry`.
   - Old audit lines without the field must still load.
5. **AC7 — owner-only alerts.**
   - `buddy notify` accepts a flag marking an alert owner-only (name it; `--owner-only` is suggested). It is stored on the alert.
   - The alert is sent with no Approve button; keep Decline only if that is simple and harmless, otherwise no buttons. Its text ends: "Only you can do this. No reply is needed; Mybuddy will not relay it."
   - A `y` reply or tap to it relays nothing and resolves nothing. It answers that this is owner-only, and that is audited as refused.
   - `prompts/sweep.md` lists the owner-only categories: credentials or logins, publishing (npm publish and similar), approvals recorded under Shaun's account, inbox or email checks, and payments.
6. Owner proof is unchanged: proven reply or alert code, markers minted only by the authorising audit entry, no codes in text. Titles and asks go through the existing `singleLine` and redaction before going into thread text.
7. Tests for each case; `bun run ci` passes. Keep it under 300 changed lines if you can. If you can't, say why in the return handoff.

## Verify with
```sh
bun install
bun run ci
```

## Known gotchas / decisions already made

- Never send or edit real Telegram messages. Tests run in temporary state folders; for manual runs set `MYBUDDY_STATE_DIR` and `HOME` to temp folders.
- Alerts already store `title` and `ask` loosely (`src/commands/notify.ts`, around line 183: `Object.assign(alert, { title, ask })`). Make them typed optional fields if you rely on them; old state must still load.
- Command handlers return `{ exit, out }`, and `exit` must not be a key inside `out`.
- After pushing, run `bun run ci --report`.
- GBrain: `projects/mybuddy`.

## Receiver ack

I will build and audit the complete thread text for relays, approvals and denials, and make owner-only alerts informational. I will keep owner proof, answers and the merge path unchanged. No open questions.

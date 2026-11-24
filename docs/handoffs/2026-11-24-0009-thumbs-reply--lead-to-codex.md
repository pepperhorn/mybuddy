# Handoff: 0009 — [quick] Thumbs-up and thumbs-down emoji count as yes and no in Telegram replies (lead → codex)

- **Date:** 2026-11-24
- **Type:** quick
- **Ledger:** 0009 · **Spec:** docs/specs/0001-thread-supervisor.md ("Inbound") · **Plan:** none (quick item)
- **Branch:** orch/0009-thumbs-reply · **Worktree:** created by T3
- **PR:** —
- **Base commit:** c8d08b3 (your worktree starts from the docs commit made on top of it)
- **Port (if running a server):** none
- **Status:** closed

## Goal
Shaun asked (2026-11-24) that a thumbs-up counts as yes and a thumbs-down as no. This item covers the emoji sent as message text (for example as a reply to an alert). Telegram message *reactions* are a separate update type and are out of scope here.

`src/telegram/parse.ts:81-82` maps `y|yes|approve|merge|ok` to verb `yes` and `n|no|deny` to verb `no`. Add 👍 (U+1F44D) to `yes` and 👎 (U+1F44E) to `no`, with or without a skin-tone modifier (U+1F3FB–U+1F3FF) and with or without a trailing variation selector. Everything else about a yes or no is unchanged: the same proof rules, the same alert-id handling (`#id 👍` parses like `#id y`), the same replies.

## Files you own
- `src/telegram/parse.ts`
- `tests/telegram/telegram.test.ts`
- `tests/inbound/inbound.test.ts` (add cases only)
- `README.md`: the `y` and `n` rows of the table under "Telegram" only (add the emoji to the first column). PR #11 (item 0008) rewrites the second column of those rows; touch only the first column so the two merge cleanly, and say in your return handoff if they conflict.
- your handoff files for key 0009

## Acceptance criteria
1. `👍`, `👍🏽` (any of the five skin tones) parse to verb `yes`; `👎` and its skin-tone forms parse to verb `no`. Surrounding whitespace is ignored as for `y`.
2. An emoji mixed with other text (for example `👍 but rename it first`) is NOT a yes or no; it keeps today's handling for other text.
3. No other emoji is accepted as yes or no.
4. A proven `👍` reply to an alert behaves exactly like a proven `y` (one inbound test for a merge or approve alert, one for a thread attention alert with a recommendation); an unproven one is refused exactly like an unproven `y`.
5. No change to proof, gates, or `src/commands/**`. Under 120 changed lines including handoffs.

## Verify with
```sh
bun install
bun test && bunx tsc --noEmit
```

## Known gotchas / decisions already made
- The webhook task only delivers updates where `body.message.text` exists; an emoji message has text, so no task change is needed.
- GBrain: nothing specific used.

## Receiver ack

I’ll parse standalone 👍 and 👎 message text as the existing yes and no
verbs, including optional skin tone and presentation selectors. I’ll cover
alert-ID parsing, ordinary text handling, and proven and unproven inbound
replies in tests, and add the aliases to the README’s Telegram table.
The existing proof and action paths remain in scope only for verification.
No open questions. GBrain project context: `default:projects/mybuddy`.

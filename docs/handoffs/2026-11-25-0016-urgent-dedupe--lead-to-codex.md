# Handoff: 0016 — [quick] Repeated urgent text alerts are sent once an hour, not every sweep (lead → codex)

- **Date:** 2026-11-25
- **Type:** quick
- **Ledger:** 0016 · **Spec:** docs/specs/0001-thread-supervisor.md ("Alerts") · **Plan:** none
- **Branch:** orch/0016-urgent-dedupe · **Worktree:** created by T3
- **PR:** —
- **Base commit:** 4007b2b (your worktree starts from the docs commit made on top of it)
- **Port (if running a server):** none
- **Status:** closed

## Goal
`buddy notify --text <message>` sends straight to Telegram with no de-duplication (`src/commands/notify.ts`, the `--text` branch at the top of `run`). The prompts use it for urgent failures ("Urgent: Mybuddy sweep stopped after a command failed. Check the audit log."). With the sweep on a 10-minute schedule, a failure that persists messages Shaun every 10 minutes (ledger S15, from the review of PR #7). The same command also carries ordinary confirmations from the inbound task, which must never be suppressed.

## Files you own
- `src/commands/notify.ts` (the `--text` path)
- `src/core/state.ts` and `src/core/types.ts`: only a small record of recent urgent texts; old state files must still load
- the notify tests, `README.md` (one or two sentences where urgent alerts are described)
- your handoff files for key 0016

Do not touch the gates, inbound, `src/telegram/**`, the prompts, or `policy.yaml`.

## Acceptance criteria
1. Only a `--text` message that starts with `Urgent:` is de-duplicated. Any other `--text` message is sent every time, exactly as today.
2. An urgent text identical to one sent in the last 60 minutes is not sent. The command exits 0 with JSON that says so (for example `sent: false, suppressed: true`) and counts the suppression.
3. The first identical urgent text after the 60 minutes is sent with a short suffix saying how many times it repeated in between (for example "(repeated 5 times since 14:10)"), and the count resets.
4. A different urgent text is sent at once. Keep at most 20 recent texts in state, as hashes, oldest dropped. No message text is stored in clear.
5. If the state file cannot be read or written, the urgent message is still sent (fail open: never lose an urgent alert to the de-duplication).
6. A paused supervisor does not block urgent text.
7. Tests cover each criterion. Under 200 changed lines including handoffs.

## Verify with
```sh
bun install
bun test && bunx tsc --noEmit
```

## Known gotchas / decisions already made
- Never send real Telegram messages; set `MYBUDDY_STATE_DIR` to a temp dir for manual runs.
- GBrain: `projects/mybuddy`.

## Receiver ack
I’ll group identical `Urgent:` texts by hash for 60 minutes after a successful send, count skipped sends, and report that count on the next delivery. Other confirmations stay unchanged. Urgent delivery bypasses pause and falls back to sending if state is unavailable. I’ll verify with fake Telegram and isolated state. No open questions.

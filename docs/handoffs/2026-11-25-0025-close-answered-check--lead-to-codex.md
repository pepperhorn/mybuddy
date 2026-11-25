# Handoff: 0025 — [quick] The sweep closes a question alert as answered only when its request is no longer pending (S24) (lead → codex)

- **Date:** 2026-11-25
- **Type:** quick
- **Ledger:** 0025 · **Spec:** docs/specs/0001-thread-supervisor.md · **Plan:** none
- **Branch:** orch/0025-close-answered-check · **Worktree:** created by T3
- **PR:** —
- **Base commit:** d54e854 (your worktree starts from the docs commit made on top of it)
- **Port (if running a server):** none
- **Status:** closed

## Goal
Review of PR #15 (https://github.com/pepperhorn/mybuddy/pull/15#pullrequestreview-6054123112): `buddy alert close --reason answered` only checks that the alert is a question alert; whether the question was really answered rests on the sweep agent. Tighten the prompt and the command's inputs so a wrong "answered" closure is harder, and fix two small leftovers from the same review.

## Files you own
- `prompts/sweep.md` (the alert-closing step only) and the sweep prompt test
- `src/commands/alert.ts` and its tests
- `README.md`: the alert-close paragraph
- your handoff files for key 0025

Do not touch gates, inbound, `src/core/**`, `src/telegram/**`, or `policy.yaml`. `buddy alert close` must stay resolve-only.

## Acceptance criteria
1. `--reason answered` requires `--request <requestId>` equal to the request id stored on the alert, and is refused (exit 2, alert stays open) when the alert has no stored request id or the ids differ. The prompt's closing step says: close as `answered` only after `t3_pending_request` with `action: "list"` for that thread shows the alert's request id is no longer pending, and pass that id. If the list call fails, do not close.
2. A merge alert whose thread no longer exists or is no longer listed can be closed with `merged` or `closed` from the alert alone, since the command already confirms with GitHub; the prompt says so (today it leaves such alerts open, `prompts/sweep.md` near the step that iterates open alerts).
3. No existing safety rule in the prompt is weakened; every `buddy` invocation in the prompt is accepted by the code (the prompt test checks the new flag).
4. Tests for each case. Under 150 changed lines including handoffs.

## Verify with
```sh
bun install
bun run ci
```

## Known gotchas / decisions already made
- Never send or edit real Telegram messages. Tests already run in temporary state folders; for manual runs set `MYBUDDY_STATE_DIR` and `HOME` to temp folders.
- After pushing, run `bun run ci --report`.
- GBrain: `projects/mybuddy`.

## Receiver ack

Ack (Codex): Match `--request` against the question alert's stored request ID and require a successful T3 pending-list check in the sweep before closing as answered. For an unlisted or gone thread, allow only GitHub-confirmed merged/closed reasons after applying exclusions. Keep closure resolve-only. No questions.

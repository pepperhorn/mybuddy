# Handoff: 0001-t2 — Telegram: send, alerts, digest, update parsing (lead → codex)

- **Date:** 2026-11-22
- **Type:** dispatch
- **Ledger:** 0001 · **Spec:** docs/specs/0001-thread-supervisor.md · **Plan:** docs/plans/0001-thread-supervisor.md (task T2)
- **Branch:** orch/0001-t2-telegram · **Worktree:** created by T3
- **PR:** —
- **Base commit:** fa19e7a (your worktree starts from the docs commit made on top of it)
- **Port (if running a server):** none
- **Status:** closed

## Goal
Build the Telegram side of the `buddy` CLI: a client that sends messages, the `notify` command that creates alerts with a hidden code and avoids repeats, the `digest` command, and a parser that turns a Telegram update into a typed action.

## Context you need
- Read the spec in full, then the plan's "Global constraints", "Shared interfaces" and "T2".
- The core from T1 is merged: read `src/core/**`, `src/cli.ts` and `tests/core/**` before writing anything. Commands are files in `src/commands/<name>.ts` exporting `run(args)`; follow `src/commands/state.ts`.

## Scope
- **In:** everything listed under plan task T2.
- **Out:** every other task's work.
- **Files you own:** `src/telegram/**`, `src/commands/notify.ts`, `src/commands/digest.ts`, `tests/telegram/**`, and your own handoff files for key `0001-t2`.
- **Do not touch:** `src/core/**`, `src/cli.ts`, `package.json`, `policy.yaml`, `docs/**` other than your handoff files, `AGENTS.md`, `CLAUDE.md`, `.ph-orch.json`, `README.md`. If you need a change in a file you don't own, stop and say so in the return handoff.

## Acceptance criteria
- [ ] Spec AC3 and AC9.
- [ ] Every "Acceptance" bullet under plan task T2, including each named test.

## Verify with
```bash
bun install
bun test && bunx tsc --noEmit
```

## Known gotchas / decisions already made
- Never nest `withState` calls in one process: the inner call blocks for 30 seconds and then fails. Do all state work for one command inside a single `withState`.
- No new runtime dependencies (`yaml` and `zod` only). All network and process calls go through an injectable function so tests touch neither the network nor GitHub.
- Tests set `MYBUDDY_STATE_DIR` to a temp directory.
- The alert code returned by `createAlert` goes into the Telegram message body only. It must never reach stdout, stderr, the audit log or an error message.
- `telegram.json` (`{chat_id, user_id, chat_type}`) lives in the state directory; tests write their own.
- GBrain: `projects/mybuddy`. No related gotchas found.

## Open questions
None.

---
## Receiver ack

I will implement the Telegram client, alert delivery and reminders, quiet-hours
flush, dry-run digest, and owner-checked update parsing for T2. I will stay
within the listed files and verify against AC3, AC9, and the T2 criteria using
synthetic inputs and injected transport. I will keep approval codes in outgoing
Telegram text and persist only their hashes. No open questions.


---
## Return (implementer → lead; fill in when done, or in a separate …-to-lead.md)

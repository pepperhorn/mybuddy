# Handoff: 0019 — [quick] Closing an alert records it before editing Telegram (S25) (lead → codex)

- **Date:** 2026-11-25
- **Type:** quick
- **Ledger:** 0019 · **Spec:** docs/specs/0001-thread-supervisor.md · **Plan:** none
- **Branch:** orch/0019-close-audit-order · **Worktree:** created by T3
- **PR:** —
- **Base commit:** a1aa14e (your worktree starts from the docs commit made on top of it)
- **Port (if running a server):** none
- **Status:** closed

## Goal
Review of PR #16 (https://github.com/pepperhorn/mybuddy/pull/16#pullrequestreview-6054577608): `buddy alert close` writes its audit entry after the Telegram edit (`src/commands/alert.ts`). If the process dies during the edit, the alert is closed in state but has no audit entry, so the digest never lists it and a wrong closure would go unseen.

## Files you own
- `src/commands/alert.ts`, `src/commands/digest.ts` (only how it reads the edit result)
- the alert-close and digest tests
- your handoff files for key 0019

## Acceptance criteria
1. The closure is durably recorded in the audit log in the same step as the state change, before any Telegram call. A crash at any point after that leaves a closure the digest will list.
2. The digest still says whether the Telegram message was edited: "edited", "not edited", or "edit status unknown" when the process stopped before the result was recorded. Record the edit result afterwards in a way that keeps one digest line per closure and never lists a closure twice.
3. Old audit entries (written before this change) still read correctly.
4. Tests include a simulated failure between the record and the edit. Under 150 changed lines including handoffs.

## Verify with
```sh
bun install
bun run ci
```

## Known gotchas / decisions already made
- Never send or edit real Telegram messages; set `MYBUDDY_STATE_DIR` to a temp dir for manual runs.
- After pushing, run `bun run ci --report` so the PR shows the `local-ci` status.
- GBrain: `projects/mybuddy`.

## Receiver ack

Ack (Codex): I’ll record each sweep closure in the locked state change before attempting a Telegram edit, then record its result separately. The digest will show one row per closure, including an unknown result if interrupted, and keep reading legacy entries. I’ll use temporary state and stubbed Telegram calls. No open questions.

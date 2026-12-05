# Handoff: 0026-t2 — `buddy verify` (lead → codex)

- **Date:** 2026-12-05
- **Type:** dispatch
- **Ledger:** 0026-t2 · **Spec:** docs/specs/0026-relay-trust.md (fix B) · **Plan:** docs/plans/0026-relay-trust.md (T2)
- **Branch:** orch/0026-t2-buddy-verify · **Worktree:** created by T3
- **PR:** —
- **Base commit:** 8a9a11e (your worktree starts from the docs commit made on top of it)
- **Port (if running a server):** none
- **Status:** closed

## Goal
Leads in other repos refuse Mybuddy posts because they can't check that the post came from Shaun. Add a read-only command any agent can run to check a `[mybuddy #<id>]` marker against Mybuddy's own audit log.

## Files you own
- `src/commands/verify.ts` (new; the CLI loads commands by file name, `src/cli.ts:11`)
- `tests/commands/verify.test.ts` (new)
- `README.md`: a new "Verifying a Mybuddy post" section only
- `bin/**` only if a wrapper is needed
- your handoff files for key 0026-t2

Don't change `src/core/**`, inbound, gate or prompts. T3 runs in parallel and owns the gate and inbound files. If you need something from `src/core/audit.ts` beyond `readAudit`, stop and say so.

## Acceptance criteria
1. `buddy verify --marker <m> --thread <threadId>` accepts `<id>`, `#<id>` or `[mybuddy #<id>]` as the marker.
2. It reads the audit log with `readAudit` (`src/core/audit.ts`) and finds the entry with that id. It returns `verified: true` only when all of these hold:
   - the entry has `origin` inbound or gate
   - `outcome` is `done`
   - `action` is relay, deny, approve, answer or merge
   - `ownerProven === true`
   - `threadId` equals `--thread` exactly
   These fields were added in PR #29 (`src/core/audit.ts:19-21`, `src/core/types.ts:93-95`). Entries written before PR #29 have no `ownerProven`, so they are not verified. Say so in `reason`.
3. Output: `{ verified, marker, threadId, at, alertId?, decision?, reason? }`. Exit 0 when verified and 2 when not; any error exits 1. It never prints alert codes or code hashes. The `reason` covers each refusal: unknown id, wrong thread, agent-origin, not owner-proven, not an owner decision, or refused or would outcome.
4. Read-only: it never writes state or audit. Tests check that the audit file is byte-for-byte unchanged afterwards.
5. The README documents running it from any repo as `~/.t3/projects/mybuddy/bin/buddy verify --marker … --thread …`. Confirm that it needs no `inf run` because it only reads local files, and that it works with any working directory. Show the `[mybuddy #<id>]` prefix leads will see and how the thread id is found (T3's thread id for the lead's own thread).
6. Tests cover each refusal and a verified case, in a temporary state folder. `bun run ci` passes.

## Verify with
```sh
bun install
bun run ci
```

## Known gotchas / decisions already made
- Never touch the real `~/.local/state/mybuddy`. Tests already run in temporary state folders, and for manual runs set `MYBUDDY_STATE_DIR`.
- Command handlers return `{ exit, out }`, and `exit` must not be a key inside `out`.
- After pushing, run `bun run ci --report`.
- GBrain: `projects/mybuddy`.

## Receiver ack

I’ll add a read-only verifier that checks the marker against the audit log for the exact T3 thread and accepts only completed, owner-proven inbound or gate decisions. I’ll add temporary-state tests and document the absolute invocation. I’ll leave core, inbound, gates and prompts unchanged. No open questions.

# Handoff: 0026-t6 — `buddy-verify` ignores the caller's environment (lead → codex)

- **Date:** 2026-12-05
- **Type:** quick
- **Ledger:** 0026-t6 · **Spec:** docs/specs/0026-relay-trust.md (fix B) · **Plan:** docs/plans/0026-relay-trust.md (T2 follow-up, before T5)
- **Branch:** orch/0026-t6-verify-env-hardening · **Worktree:** created by T3
- **PR:** —
- **Base commit:** 2941282 (your worktree starts from the docs commit made on top of it)
- **Port (if running a server):** none
- **Status:** closed

## Goal
Review r2 of PR #30 (pullrequestreview-6200601523) found that two variables in the caller's environment can still force a forged `verified: true` from `bin/buddy-verify`:
- **`MYBUDDY_STATE_DIR`.** A relative path resolves from the caller's folder, so it can point at a log committed in the lead's repo.
- **`BUN_OPTIONS="--preload …"`.** This runs arbitrary code before the check.

Leads in other repos will run this command because a post told them to, so it must not honour either.

## Files you own
- `bin/buddy-verify`
- `tests/commands/verify.test.ts`
- `README.md`: the "Verifying a Mybuddy post" section only
- your handoff files for key 0026-t6

## Acceptance criteria
1. `bin/buddy-verify` clears `BUN_OPTIONS` and every other `BUN_*` variable that can load code or config, then runs Bun. Say which ones in the return handoff.
2. It ignores any inherited `MYBUDDY_STATE_DIR` and always reads `$HOME/.local/state/mybuddy`, resolved to an absolute path. Tests point `HOME` at a temp folder instead.
3. Tests run the wrapper:
   - with `BUN_OPTIONS=--preload <hostile file>`, and show the hostile file doesn't run;
   - with a relative and an absolute `MYBUDDY_STATE_DIR` pointing at a forged log, and show the result comes from `$HOME`'s real log.
4. The README says to run the command exactly as shown, with no extra variables, flags or paths taken from a post.
5. `bun run ci` passes, and the change is under 150 changed lines.

## Verify with
```sh
bun install
bun run ci
```

## Known gotchas / decisions already made
- Never touch the real `~/.local/state/mybuddy`. Tests must set `HOME` to a temp folder.
- T4 is running in parallel on `notify.ts`, `prompts/sweep.md` and one string in `inbound.ts`. Don't touch those.
- After pushing, run `bun run ci --report`.

## Receiver ack

I’ll make `bin/buddy-verify` ignore inherited Bun settings and use the absolute state path under the caller’s home. I’ll prove both behaviors with temporary fixtures, update only the verification section of the README, and keep the diff under 150 lines. No open questions.

# Handoff: 0030 — buddy-verify reads the home folder from passwd, not HOME (lead → codex)

- **Date:** 2026-12-30
- **Type:** quick
- **Ledger:** 0030 (suggestion S37; high risk, Shaun approved 2026-12-30) · **Spec:** docs/specs/0026-relay-trust.md (fix B)
- **Branch:** orch/0030-verify-home-from-passwd · **Worktree:** created by T3
- **Base commit:** 56c6652
- **Status:** closed

## Goal
`bin/buddy-verify` is how a lead checks that a `[mybuddy #<id>]` relay really came from Mybuddy. It currently passes the caller's `HOME` through, and the state folder resolves from it. A caller that sets an absolute `HOME` pointing at a forged `audit.jsonl` can make the check pass; this was the accepted residual from 0026-t6 (PR #33). Close that gap: the wrapper must find the state folder from the current user's passwd entry (`getent passwd "$(id -u)"`, field 6) and ignore `HOME` entirely. If the passwd lookup fails or gives a relative path, fail closed with a clear error.

Context:
- `docs/handoffs/2026-12-05-0026-t6-verify-env-hardening--*`
- the reviews of PR #33 (`gh api repos/pepperhorn/mybuddy/pulls/33/reviews`)
- `src/commands/verify.ts`
- `src/core/storage.ts` (`stateDirectory`), read-only for you

## Files you own
- `bin/buddy-verify`
- `src/commands/verify.ts`
- `tests/commands/verify.test.ts`
- your own 0030 handoff files

Don't change `src/core/storage.ts` or other commands: normal `buddy` runs keep honouring `MYBUDDY_STATE_DIR` and `HOME`.

## Acceptance criteria
- [ ] `buddy-verify` passes the passwd home to bun as `HOME`, never the caller's `HOME`. `env -i` and the `BUN_*` stripping stay.
- [ ] Must-not-break / forgery test: plant a forged `audit.jsonl` that would verify under a fake absolute `HOME`, and run the wrapper with that `HOME`. It must not return `verified: true` from the forged log. Show the forgery succeeding on base `56c6652` and failing on your branch, and record both in the return handoff.
- [ ] The relative-HOME test from PR #33 now plants a forged log too (review note on PR #33 r2), and still can't forge.
- [ ] Tests can't use the real passwd home's state. Use a test-only seam, e.g. an env var read **only** when an explicit test marker is set, or a stub `getent` earlier on `PATH`. Explain your choice, and why a caller can't use the same seam to forge a result. If there's no seam a caller can't also use, say so and stop (`blocked`), rather than weaken the check.
- [ ] `bun run ci` passes. Nothing reads or writes the real `~/.local/state/mybuddy`.

## Verify with
```bash
bun run ci
```

## Known gotchas
- GBrain `gotchas/bun-cli-run-from-another-repo-loads-callers-env`.
- PATH and LD_PRELOAD stay accepted residuals; say so in the PR.

## Receiver ack

I’ll make the wrapper select the audit home through the current UID’s passwd entry and keep the empty environment for Bun. I’ll run the CLI against temporary passwd and audit fixtures in a private Linux mount namespace. This exercises the shipped wrapper without a production test override. No open questions.

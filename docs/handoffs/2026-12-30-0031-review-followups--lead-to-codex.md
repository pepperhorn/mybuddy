# Handoff: 0031 — Review follow-ups from 0028–0030 (lead → codex)

- **Date:** 2026-12-30
- **Type:** quick
- **Ledger:** 0031 (S42, S43, S44) · **Spec:** none · **Plan:** none
- **Branch:** orch/0031-review-followups · **Worktree:** created by T3
- **Base commit:** 386144b
- **Status:** closed

## Goal
Three small follow-ups from the reviews:
1. **S42:** `buddy log` parses its own flags with `node:util` `parseArgs` (`src/commands/log.ts`). Its bad-flag and bad-`--outcome` errors must start with `Usage:` and keep the detail, matching what PR #39 did for `parseFlags` in `src/gate/args.ts`. The sweep runs `buddy log` (`prompts/sweep.md:234`), and an error starting with `Usage:` doesn't stop a sweep.
2. **S43:** `README.md` around line 53 says the verifier reads the audit log under `$HOME/.local/state/mybuddy`. Since PR #38, `bin/buddy-verify` uses the current user's passwd home and ignores `HOME`. Correct the sentence.
3. **S44:** add a digest length test. It uses 20 closure rows at full width, with the longest `alertCloseLabels` value, and the maximum dry-run lines. Assert the sent text is ≤ `TELEGRAM_TEXT_LIMIT`. The PR #37 review measured 4,046 of 4,096 characters with about 50 to spare, so pin it.

## Files you own
- `src/commands/log.ts`
- the test file that covers `buddy log` (find it under `tests/`), or a new `tests/commands/log.test.ts`
- `README.md`
- `tests/telegram/telegram.test.ts` (the new digest length test only)
- your own 0031 handoff files

## Acceptance criteria
- [ ] Unknown option, a missing value, and a bad `--outcome` for `buddy log` all give `Usage:`-prefixed errors with the original detail. Valid calls are unchanged, and a real failure such as a write error is not relabelled.
- [ ] The README describes the passwd-home behaviour accurately.
- [ ] The worst-case digest test exists and passes, and would fail if the digest went over the limit. Show this by temporarily lowering the limit, or describe how you checked.
- [ ] `bun run ci` passes. Tests use a temp `MYBUDDY_STATE_DIR` and `HOME`.

## Verify with
```bash
bun run ci
```

## Receiver ack

I’ll make flag and outcome errors from `buddy log` start with `Usage:` while preserving their detail and the separate audit write error. I’ll update the verifier’s README entry to name the passwd home and test the digest with 20 full-width closure rows and the maximum dry-run lines. I’ll run CI with temporary home and state directories. No open questions.

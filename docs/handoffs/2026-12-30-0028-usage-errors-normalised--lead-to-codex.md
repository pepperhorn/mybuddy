# Handoff: 0028 — Flag errors from gate and reconcile are usage errors (lead → codex)

- **Date:** 2026-12-30
- **Type:** quick
- **Ledger:** 0028 (suggestion S39) · **Spec:** none · **Plan:** none
- **Branch:** orch/0028-usage-errors-normalised · **Worktree:** created by T3
- **Base commit:** 56c6652
- **Status:** closed

## Goal
PR #35 taught the sweep (`prompts/sweep.md`) that an error starting with `Usage:` means nothing ran, so the sweep doesn't stop for it. Two cases still slip past:
- raw `node:util` `parseArgs` errors from `parseFlags` in `src/gate/args.ts`, such as `Option '--pr <value>' argument missing` or `Unknown option '--badflag'`, which `buddy gate merge --pr` and `buddy reconcile --thread` both produce;
- `reconcile`'s `Expected a non-negative integer position`.

These still stop sweeps. Make every such bad-input error thrown by `parseFlags`, and by `src/commands/reconcile.ts` input validation, start with `Usage:` and keep the original detail. For example: `Usage: unknown option '--badflag'`.

Context: the review of PR #35 (`gh api repos/pepperhorn/mybuddy/pulls/35/reviews`), item 1.

## Files you own
- `src/gate/args.ts`
- `src/commands/reconcile.ts`
- `tests/gate/args.test.ts` (new, or add to an existing args test)
- `tests/gate/reconcile.test.ts`
- your own 0028 handoff files

Don't touch gate.ts, prompts or the sweep wording.

## Acceptance criteria
- [ ] Every error `parseFlags` raises for bad flags (unknown, missing value, unexpected positional, empty value) starts with `Usage:` and includes the original detail.
- [ ] Bad `--position` / `--skip-to` values in reconcile give a `Usage:`-prefixed error. No state is written and nothing is sent.
- [ ] The tests above cover `buddy gate merge --pr` (missing value), an unknown option, and `buddy reconcile --thread` (missing value) through the real command entry points.
- [ ] Existing callers, including `gate.ts` `parseOrAudit`, `verify` and `approvals`, keep working. Assertions in other test files that expect the old text: list them in your return handoff rather than editing files you don't own.
- [ ] `bun run ci` passes. Tests use a temp `MYBUDDY_STATE_DIR` and `HOME`.

## Verify with
```bash
bun run ci
```

## Receiver ack

I’ll prefix malformed flag errors from the shared parser and invalid reconcile positions with `Usage:` and preserve the diagnostic detail. I’ll exercise the gate and reconcile CLI entry points with temporary home and state directories and verify that malformed reconcile input writes no state and sends nothing.

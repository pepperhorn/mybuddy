# Handoff: 0024 — [quick] The test setup fails loudly when a test file would miss its protections (S33) (lead → codex)

- **Date:** 2026-11-25
- **Type:** quick
- **Ledger:** 0024 · **Spec:** docs/specs/0001-thread-supervisor.md · **Plan:** none
- **Branch:** orch/0024-test-setup-strict · **Worktree:** created by T3
- **PR:** —
- **Base commit:** d54e854 (your worktree starts from the docs commit made on top of it)
- **Port (if running a server):** none
- **Status:** closed

## Goal
Reviews of PR #25 and PR #26 (https://github.com/pepperhorn/mybuddy/pull/26#pullrequestreview-6056211526): `tests/setup.ts` rewrites each test file as it loads to apply the 30 s timeout and the state-folder protection. A test file whose `bun:test` import is written differently (for example across several lines), or a `.tsx`/`.js` test file, silently misses both, so a late write from it could reach another test's folder. Make that impossible to miss.

## Files you own
- `tests/setup.ts`, `tests/**` (new tests for the setup only), `bunfig.toml`
- your handoff files for key 0024

## Acceptance criteria
1. If a file under `tests/` that Bun treats as a test file is loaded and the setup cannot apply its rewrite, the run fails with a message naming the file and what was expected. This covers multi-line or aliased `bun:test` imports and `.tsx`, `.js`, `.mts` test files (either handle them or fail loudly).
2. A multi-line `bun:test` import is handled, not just rejected, if that is simple.
3. A test proves the failure case with a fixture file kept outside the normal test glob. No existing test is deleted, skipped or weakened. No change under `src/**` or `scripts/**`. Under 100 changed lines including handoffs.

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

I will apply the existing timeout and state protection to multiline imports, reject test files I cannot rewrite with a file-specific diagnostic, and prove the failure with a fixture outside normal discovery. No open questions.

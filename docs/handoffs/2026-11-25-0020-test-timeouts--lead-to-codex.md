# Handoff: 0020 — [quick] Tests stop timing out when the machine is busy (S30) (lead → codex)

- **Date:** 2026-11-25
- **Type:** quick
- **Ledger:** 0020 · **Spec:** docs/specs/0001-thread-supervisor.md · **Plan:** none
- **Branch:** orch/0020-test-timeouts · **Worktree:** created by T3
- **PR:** —
- **Base commit:** afd2ba6 (your worktree starts from the docs commit made on top of it)
- **Port (if running a server):** none
- **Status:** closed

## Goal
Tests fail intermittently on this machine. Review of PR #22 (https://github.com/pepperhorn/mybuddy/pull/22#pullrequestreview-6055444872) caught it: with a load average of about 35 (many agents running), two telegram-suite tests and one gate test hit Bun's default 5 s per-test timeout; each passes alone in about 1 s. Earlier, one of 287 tests failed once on main and passed in the next 10 runs. Find which tests are slow and why, and make the suite reliable under load without hiding real hangs.

## Files you own
- `bunfig.toml` (new, test settings only)
- test files under `tests/**`: only to remove avoidable slowness (real sleeps, real lock waits, repeated subprocess spawns, unnecessary key stretching rounds) or set a per-test timeout on a test that is legitimately slow
- `src/**` only if a test-only injection point (for example a clock or a shorter lock timeout passed in by the test) is needed to remove a real wait; no behaviour change in production paths
- your handoff files for key 0020

## Acceptance criteria
1. List in the return handoff the 10 slowest tests with their times (measured alone and in the full run), and what makes each slow.
2. Remove avoidable waits where that is simple and safe. Then set a suite-wide per-test timeout that leaves real headroom (suggested 30 s) in `bunfig.toml`, so `bun test` and `bun run ci` both use it.
3. Demonstrate reliability under load: run the full suite 10 times while the machine is loaded (for example several `yes > /dev/null` processes pinned for the duration, then stopped) and paste the pass counts. All 10 must pass.
4. No test is deleted, skipped, or weakened in what it asserts. No production behaviour changes. Under 150 changed lines including handoffs.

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

I’ll profile the full suite and its ten slowest tests, cut avoidable test waits, and verify a finite suite timeout with ten loaded runs. I’ll use temporary state and Telegram fixtures. No open scope questions.

# Handoff: 0023 — [quick] Tests can never write to the real state folder (lead → codex)

- **Date:** 2026-11-25
- **Type:** quick
- **Ledger:** 0023 · **Spec:** docs/specs/0001-thread-supervisor.md ("State and audit") · **Plan:** none
- **Branch:** orch/0023-test-state-isolation · **Worktree:** created by T3
- **PR:** —
- **Base commit:** 53a7632 (your worktree starts from the docs commit made on top of it)
- **Port (if running a server):** none
- **Status:** closed

## Goal
Review of PR #25 (https://github.com/pepperhorn/mybuddy/pull/25#pullrequestreview-6055969426): Bun does not stop a test that times out, and the state folder is looked up on every call. If `MYBUDDY_STATE_DIR` is unset when a timed-out test keeps running after its cleanup, its writes go to the real state folder, `~/.local/state/mybuddy`, which holds the live supervisor's flags, alerts and audit log. The same late writes can also land in the next test's folder and fail it with a confusing "Incomplete last line in audit.jsonl". The lead runs `bun run ci` on main on the machine that runs the live supervisor, so this must be impossible, not just unlikely. (The lead checked the live folder on 2026-11-25 after two timed-out runs: no test rows were found.)

## Files you own
- `tests/setup.ts`, `bunfig.toml` (test settings only), test files under `tests/**` (only how they set up and tear down the state folder)
- `scripts/ci.ts`: only to set a throwaway `MYBUDDY_STATE_DIR` for the child `bun test` process while still writing its own logs to the real `ci-logs/` folder
- your handoff files for key 0023

No change under `src/**`. If you believe production code must change, stop and report.

## Acceptance criteria
1. During any test run (`bun test`, a single file, or `bun run ci`), `MYBUDDY_STATE_DIR` is always set to a temporary folder before any test code runs, and is never unset by a test's cleanup: cleanup restores it to a run-wide temporary folder, never to "unset" and never to the caller's real value.
2. A test proves it: with `MYBUDDY_STATE_DIR` unset in the parent environment and `HOME` pointed at a temp folder, running a test file leaves `$HOME/.local/state/mybuddy` nonexistent. Add a second test or assertion that a write attempted after a test's cleanup lands in the run-wide temp folder.
3. A late write from a finished test cannot land in the next test's folder (for example each test's folder is unique and is not reused, and the fallback folder is separate from every test's own).
4. `bun run ci` still writes its log under the real state folder's `ci-logs/` and prints the path. No test is deleted, skipped or weakened. Under 150 changed lines including handoffs.

## Verify with
```sh
bun install
bun run ci
```

## Known gotchas / decisions already made
- Bun 1.4.4 ignores `[test] timeout` in `bunfig.toml`, and a preload only covers the first file; see the 0020 return handoff for how `tests/setup.ts` works around this.
- After pushing, run `bun run ci --report`.
- GBrain: `projects/mybuddy`.

## Receiver ack

I’ll establish a temporary baseline before tests load, isolate fixture and late writes, and keep CI reporting and log placement intact. I’ll prove the boundaries with an isolated child run, without touching live state or sending Telegram messages. No open scope questions.

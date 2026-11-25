# Handoff for 0020 — Test timeouts (codex → lead)

- **Date:** 2026-11-25
- **Type:** return
- **Ledger:** 0020 (S30) · **Plan:** none
- **Context:** [dispatch](2026-11-25-0020-test-timeouts--lead-to-codex.md) and [supervisor spec](../specs/0001-thread-supervisor.md)
- **Branch:** `orch/0020-test-timeouts` · **Base:** `e992d78` · **Changes through:** `d271229`
- **Worktree:** `/home/shaun/.t3/worktrees/mybuddy/t3-cd0f6fdf-23e46277bae39efe`
- **PR:** [#25](https://github.com/pepperhorn/mybuddy/pull/25) (draft)

## Outcome and scope

Done. `bunfig.toml` preloads a small plugin that sets a 30-second deadline for each TypeScript test file under `tests/`. It leaves explicit timeouts alone, including the 20-writer test’s 15 seconds. Bun 1.4.4 ignores a direct `[test] timeout` key and resets a top-level preload timeout after the first file. The plugin sets the deadline when each test file loads. Two separate probe files both passed at 5.25 seconds, and the second file’s 31-second probe failed at 30 seconds. [Bun test configuration](https://bun.com/docs/test/configuration)

The two digest tests now seed their 62 historical audit rows with two fixture writes instead of 62 locked, synced appends. The real digest still reads and parses the file. The follow-up audit append and the mixed test's alert closure still use production functions. Assertions, test count, real cross-process locking tests, and production code are unchanged.

## Baseline profile

Bun 1.4.4 JUnit per-test wall time on the baseline, ranked by one full run (320 passed in 17.69 s). “Alone” runs exactly the named test with a file and anchored name filter. Scheduler and disk load varied between measurements.

| Test | Full (ms) | Alone (ms) | Work |
|---|---:|---:|---|
| 20 separate state writers lose no update and append intact audit lines | 2830 | 1057 | 20 Bun workers compete for real state/audit locks, hold each state transaction open briefly, and sync writes |
| a changing inconsistent position sends one attention alert and one reminder | 667 | 500 | Four CLI launches and four notify calls with real fixture state I/O |
| legacy zero without reconciliation is read as no checkpoint | 570 | 559 | Five CLI launches with a real reconcile and state write |
| a mixed digest bounds closures, ignores owner resolutions, and retries both sections | 560 | 612 | 32 locked, synced setup appends plus real closure writes and three digest calls |
| unknown commands, extra args and invalid values produce one JSON error | 517 | 533 | Ten CLI launches to verify exit codes and JSON errors |
| state commands persist state across invocations from another directory | 484 | 413 | Six real CLI launches across a series of synced state writes |
| latest 6 below reconciled 9 is inconsistent | 425 | 193 | Three CLI launches for reconcile, set-position, and check-position |
| the reconciled position is changed until the disposition catches up | 406 | 203 | Three CLI launches and a real checkpoint update |
| the default policy path is independent of the working directory | 376 | 91 | Imports the policy loader in a fresh Bun process with a different working directory |
| the log parser accepts every outcome documented in the sweep prompt | 369 | 353 | Five CLI launches with real audit appends |

PR #22's other named timeout, “a digest counts overflow once and catches up even when the next audit batch is large,” took 214 ms in the baseline full run. In the first full CI run after fixture seeding, it took 32 ms and the mixed digest took 419 ms. Those are single-run comparisons, not controlled benchmarks.

## Verification

`bun install && bun run ci` with `MYBUDDY_STATE_DIR` set to a temporary directory and live Telegram credentials absent:

```text
 320 pass
 0 fail
 1857 expect() calls
Ran 320 tests across 14 files. [68.75s]
$ bunx tsc --noEmit
320 pass, tsc clean
```

The initial 12-worker calibration was stopped without counting a run when host load exceeded 50. Several CLI cases without an explicit timeout had already passed beyond the old 5-second limit. A four-worker attempt with the first-file-only preload then hit the stock 5-second timeout in “a digest sent during the edit does not repeat the closure when its result arrives” (319 pass, 1 fail). Both sets of workers were stopped and reaped before retesting with the corrected preload.

Ten separate `bun test` runs with four busy `yes` processes pinned to CPUs 0–3. Workers were stopped and reaped. Each run had a fresh temporary state directory.

```text
Run 01 (1-min load 23.98, exit 0): 320 pass, 0 fail; Ran 320 tests across 14 files. [58.84s]
Run 02 (1-min load 23.09, exit 0): 320 pass, 0 fail; Ran 320 tests across 14 files. [65.77s]
Run 03 (1-min load 27.54, exit 0): 320 pass, 0 fail; Ran 320 tests across 14 files. [48.72s]
Run 04 (1-min load 24.57, exit 0): 320 pass, 0 fail; Ran 320 tests across 14 files. [52.36s]
Run 05 (1-min load 23.94, exit 0): 320 pass, 0 fail; Ran 320 tests across 14 files. [33.91s]
Run 06 (1-min load 28.14, exit 0): 320 pass, 0 fail; Ran 320 tests across 14 files. [55.44s]
Run 07 (1-min load 24.41, exit 0): 320 pass, 0 fail; Ran 320 tests across 14 files. [30.42s]
Run 08 (1-min load 20.74, exit 0): 320 pass, 0 fail; Ran 320 tests across 14 files. [36.04s]
Run 09 (1-min load 18.81, exit 0): 320 pass, 0 fail; Ran 320 tests across 14 files. [27.23s]
Run 10 (1-min load 22.06, exit 0): 320 pass, 0 fail; Ran 320 tests across 14 files. [40.12s]
Stopped all 4 load workers.
```

No production files, ledger, live state, or real Telegram messages changed. No test was removed, skipped, or had an assertion changed.

## Known gotchas and follow-ups

- GBrain context: `projects/mybuddy`. The [PR #22 review](https://github.com/pepperhorn/mybuddy/pull/22#pullrequestreview-6055444872) supplies the timeout history.
- Keep the real lock and subprocess work in the tests that verify those contracts. Use seeded JSONL for large historical datasets when the audit writer is outside the test’s scope.
- No open implementation questions. The lead owns review and merge.

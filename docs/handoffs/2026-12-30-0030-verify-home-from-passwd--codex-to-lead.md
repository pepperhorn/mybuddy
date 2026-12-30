# Handoff for 0030 — verifier home from passwd (Codex → lead)

- **Date:** 2026-12-30
- **Type:** return
- **Ledger:** 0030 (S37)
- **Context:** [Dispatch](2026-12-30-0030-verify-home-from-passwd--lead-to-codex.md), [spec 0026 fix B](../specs/0026-relay-trust.md), [PR #33 round 2](https://github.com/pepperhorn/mybuddy/pull/33#pullrequestreview-6200682730)
- **Branch:** `orch/0030-verify-home-from-passwd`
- **Worktree:** `/home/shaun/.t3/worktrees/mybuddy/t3-abf85308-1ee64001df5e1568`
- **Outcome:** done
- **Base for regression:** `56c6652515af8f940d4a310324a21cf3235af3ea`
- **Tested code:** `f3793def7dd483846abe259ad6ff4a83a82be787`

## What changed

`bin/buddy-verify` looks up the current UID in passwd and passes field 6 as `HOME` to Bun. The wrapper exits 1 with an error on stderr when the lookup fails or the home is empty or relative. It starts Bun from the Mybuddy checkout with `env -i` and `--no-env-file`.

## Proof of done

- **Absolute caller home.** Ran `bun --no-env-file test tests/commands/verify.test.ts -t 'caller HOME \(absolute\)'` against the base wrapper in a detached worktree with the candidate test. The test failed as expected. The fixture marker existed only under the caller’s home, and the base returned exit 0 and `verified: true`. On the candidate, the same check returned exit 2, `verified: false`, and `Unknown audit ID`.
- **Relative caller homes.** Fixtures for `.` and `../x` each contained a matching audit row under the caller’s home. Both runs returned exit 2, `verified: false`, and `Unknown audit ID`.
- **Passwd lookup and clean environment.** A matching row in the passwd home verified, including with a space in the path. Missing, empty, and relative passwd homes returned exit 1 and empty stdout. The caller configuration, `BUN_OPTIONS` and `MYBUDDY_STATE_DIR` checks passed. A missing audit log created neither a state directory nor a lock.
- **Isolation and CI.** The verifier tests used temporary passwd, NSS and audit fixtures. CI logged to a temporary `MYBUDDY_STATE_DIR`. The real Mybuddy state directory was outside both runs. `sh -n bin/buddy-verify` passed. `bun run ci` passed before and after `orch-deslop` with 404 tests, zero failures, and a clean TypeScript check. The cleanup formatted the test shell snippet and dropped an unnecessary recursive directory creation.
- **Scope.** The diff contains the wrapper, verifier tests and the two task handoffs.

## Decisions made

- The wrapper calls `/usr/bin/id` and `/usr/bin/getent` directly. Tests mount their temporary passwd and NSS files inside a private Linux user and mount namespace and execute the shipped wrapper unchanged. This adds no override that callers can pass to the verifier. The test runner needs util-linux `unshare`, `mount`, and permission to create user and mount namespaces. These were available on the worktree host.
- The verifier trusts the caller’s `PATH` for the Bun launch and the loader environment at startup, including `LD_PRELOAD`.

## Context and follow-ups

GBrain context used `projects/mybuddy` and `gotchas/bun-cli-run-from-another-repo-loads-callers-env`. The lead can update the gotcha once this merges. Cross-model review is pending.

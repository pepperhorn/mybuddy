# Handoff 0023 — Test state isolation (Codex → lead)

- **Date/type:** 2026-11-25, return · **Outcome:** done
- **Context:** [dispatch](2026-11-25-0023-test-state-isolation--lead-to-codex.md), [spec](../specs/0001-thread-supervisor.md), [0020 return](2026-11-25-0020-test-timeouts--codex-to-lead.md)
- **Branch:** `orch/0023-test-state-isolation` in `/home/shaun/.t3/worktrees/mybuddy/t3-2a8f56f3-3f12f404b06f9629` · **Base/implementation:** `c7e3d5f` / `6d7c8ba` · **PR:** [#26](https://github.com/pepperhorn/mybuddy/pull/26) (draft)
- **Scope:** Owned test fixtures, setup and CI test-child environment only. No production, ledger, live state outside CI logs, or real Telegram activity.
- **Decisions made:** Bun 1.4.4 runs hooks and test bodies in separate async contexts. The existing loader scopes each body to its fixture. Teardown restores a separate run path, which late work sees even while another fixture is active. The fallback is created on demand because Bun skips process-exit hooks in test mode.
- **Verification:** `bun install && bun run ci` → `325 pass`, `0 fail`, `1896 expect() calls`, `325 pass; tsc clean`. CI printed its real `ci-logs/` path.
- **Regression evidence:** Single-file child without a state override left fake HOME untouched and wrote late state only to the fallback. A separate 20 ms timeout probe reproduced this while another fixture was active and ignored a synthetic caller override.
- **Open questions / follow-ups:** None. Lead owns review and merge. GBrain context was [default:projects/mybuddy].

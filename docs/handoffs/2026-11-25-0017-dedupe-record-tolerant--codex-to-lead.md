# Handoff: 0017 — Tolerate a damaged urgent text cache (codex → lead)

- **Date:** 2026-11-25 · **Type:** return · **Ledger:** 0017
- **Branch:** `orch/0017-dedupe-record-tolerant` · **Worktree:** T3 implementation worktree
- **Base:** `2aa9670` · **Plan:** none · **Port:** none
- **Context:** [Dispatch and receiver ack](2026-11-25-0017-dedupe-record-tolerant--lead-to-codex.md), [spec](../specs/0001-thread-supervisor.md#state-and-audit)
- **GBrain:** `projects/mybuddy` (project context)

## Return

- **Outcome:** done. Missing cache is accepted. A malformed or oversized cache is dropped in memory and removed on the next successful state write. Other fields keep their previous validation. No cache data is logged. Suppressed urgent texts return `repeats` with the updated count.
- **Scope:** `src/core/state.ts`, the `--text` suppressed result in `src/commands/notify.ts`, their core and Telegram tests, and the 0017 handoffs. Gates, inbound, Telegram client, and policy are unchanged.
- **Commits:** `dc2d43b` ack, `4879461` implementation, plus this handoff.
- **PR:** [#20](https://github.com/pepperhorn/mybuddy/pull/20), draft against `main`.
- **Decision:** discard the entire cache if any entry fails validation. The cache is disposable, and writes still reject invalid new entries.
- **Open questions:** none. Cross-model review is next.

## Verification

`bun install && bun run ci` exited 0 with 313 pass, 0 fail, and tsc clean. Tests cover missing, wrong-type, malformed, and oversized caches, unchanged non-cache state, clean rewrite, and counts 1 and 2. All runs used temporary state and no real Telegram sends. Run `bun run ci --report` after publishing.

# Handoff: 0022 — Local CI report lookup and failure counts (codex → lead)

- **Date:** 2026-11-25
- **Type:** return
- **Ledger:** 0022 · [Spec](../specs/0001-thread-supervisor.md) · [Dispatch](2026-11-25-0022-ci-report-fetch--lead-to-codex.md)
- **Branch:** `orch/0022-ci-report-fetch` · **Worktree:** T3 implementation worktree
- **PR:** [Draft against main for this branch](https://github.com/pepperhorn/mybuddy/pulls?q=is%3Apr+head%3Aorch%2F0022-ci-report-fetch)
- **Base:** `e992d78` · **Implementation:** `fec50db` · **Outcome:** done

## Scope and decisions made

- `scripts/ci.ts` checks the full starting SHA through GitHub's commit API before posting. No locally fetched ref or tip is needed. A failed lookup skips the post and preserves the checks' exit code.
- A failed run includes Bun's pass and fail counts when available, plus the type-check result. If Bun exits without counts, it says `tests failed`. Descriptions are capped at 140 characters.
- `tests/scripts/ci.test.ts` stubs GitHub and covers the exact SHA, lookup and post errors, moved HEAD, and separate test and type-check failures. Only those two files and the 0022 handoffs changed.
- GBrain context: `projects/mybuddy`. No live state or Telegram actions were used.

## Verification and next step

```text
$ bun install && bun run ci
324 pass
0 fail
$ bunx tsc --noEmit
324 pass; tsc clean
```

Both local runs used a temporary `MYBUDDY_STATE_DIR`. After the draft opens, `bun run ci --report` posts the exact-head `local-ci` result for the lead's review. No open questions.

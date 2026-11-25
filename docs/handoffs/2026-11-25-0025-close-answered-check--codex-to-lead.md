# Handoff: 0025 — Close answered alerts by request ID (Codex → lead)

- **Date/type:** 2026-11-25, return · **Outcome:** done
- **Context:** [Dispatch](2026-11-25-0025-close-answered-check--lead-to-codex.md), [spec](../specs/0001-thread-supervisor.md), [PR #15 review](https://github.com/pepperhorn/mybuddy/pull/15#pullrequestreview-6054123112), GBrain `projects/mybuddy`.
- **Branch/worktree:** `orch/0025-close-answered-check` in `/home/shaun/.t3/worktrees/mybuddy/t3-f0505d3a-5b3e8e0095ea53bf`
- **Start/ack/implementation:** `2414d3b` / `45949ff` / `cf6e235` · **PR:** [draft by branch](https://github.com/pepperhorn/mybuddy/pulls?q=is%3Apr+head%3Aorch%2F0025-close-answered-check)
- **Owned scope:** Alert command and tests, sweep closure steps and prompt test, README alert-close paragraph, and the two handoffs. No gates, inbound, core, Telegram implementation, policy, or ledger changes.
- **Acceptance:** Missing, blank or mismatched request IDs refuse closure without an edit or closure audit. The sweep passes the stored ID only after a successful T3 list omits it. If T3 says a thread is missing, the sweep may close a single merge alert only for a terminal state GitHub confirms.
- **Decisions:** T3 verifies pending status. The CLI only checks the ID. `--missing-thread` checks exclusions using the stored project, which `openAlerts` does not expose. The prompt still excludes known sweep/inbound IDs and leaves transient read failures alone. Neither path answers, approves or merges.
- **Verification:** Ran `bun install && bun run ci` twice green, including after the pre-push wording cleanup. Tests used temporary state and mocked Telegram/GitHub calls. No live state access outside CI logs.
  ```text
   330 pass
   0 fail
   1924 expect() calls
  Ran 330 tests across 14 files. [11.47s]
  $ bunx tsc --noEmit
  330 pass; tsc clean
  ```
- **Follow-up:** Lead owns cross-model review and merge. The S24 field rename remains out of scope because it touches protected files. No open questions.

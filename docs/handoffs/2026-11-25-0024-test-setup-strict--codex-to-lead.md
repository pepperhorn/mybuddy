# Handoff: 0024 — Strict test setup (codex → lead)

- **Date/status:** 2026-11-25 · return · fix round done
- **Ledger:** 0024 · **Spec:** [0001](../specs/0001-thread-supervisor.md) · **Plan:** none · **Dispatch:** [brief and ack](2026-11-25-0024-test-setup-strict--lead-to-codex.md)
- **Branch:** `orch/0024-test-setup-strict` · **Worktree:** `t3-5ec6b7fc-e89f6e800b23a7b2` · **Base:** `2414d3b` · **PR:** https://github.com/pepperhorn/mybuddy/pull/28

Only the setup, its tests and hidden fixtures, and the two handoffs changed. Multiline imports keep the 30 s timeout and state isolation. Unsupported imports or extensions fail before registration. `Bun.main` covers explicitly selected files without test suffixes.
The reviewed head `7870a62` inserted two newlines before the source. The revised prefix uses spaces, and the hidden assertion fixture now reports `:5:13` instead of line 7.
Applied the diagnostic suggestion for unsupported extensions (for example, `found .mts`) and shortened the import diagnostic. Left the pre-existing test modifiers for a follow-up so this fix does not change how tests register. GBrain: `[default:projects/mybuddy]`.

**Verification.** `bun install && bun run ci` → `330 pass`, `0 fail`, `330 pass; tsc clean`. The fixture test failed on the reviewed setup and passed with the fix. No open questions.

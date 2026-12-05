# Handoff: 0026-t3 — In ph-orch repos, merges go to the lead (codex → lead)

- **Date:** 2026-12-05 · **Type:** return · **Status:** ready for review
- **Branch:** `orch/0026-t3-phorch-merge-to-lead` · **Worktree:** `/home/shaun/.t3/worktrees/mybuddy/t3-4af68f21-bc7c9b2328fbe0e0`
- **Base:** `143a65f` (includes `8a9a11e`) · **Code commit:** `4bd4549` · **PR:** [Draft by branch](https://github.com/pepperhorn/mybuddy/pulls?q=is%3Apr+head%3Aorch%2F0026-t3-phorch-merge-to-lead)
- **Context:** [Spec C](../specs/0026-relay-trust.md#goals), [plan T3](../plans/0026-relay-trust.md#t3--ph-orch-merges-go-to-the-lead-c), [dispatch](2026-12-05-0026-t3-phorch-merge-to-lead--lead-to-codex.md)

## Outcome

Done. Mybuddy checks the PR repo’s default branch for `.ph-orch.json`. It refuses auto-merge there and relays an owner-proven yes for an open PR at the approved head, including drafts. The sweep only asks on a draft when the thread asks Shaun to approve that merge. Lookup errors other than HTTP 404 refuse the merge. Changes are limited to the gate, audit, inbound, GitHub read, sweep merge guidance, tests and handoffs. No open questions.

## Decisions made

- Dry run blocks ph-orch approval relays. It leaves the alert open and writes no relay marker. Non-ph-orch merge checks and dry-run rules stay as they were.
- The lead’s follow-up makes proven answers and confirmed non-ph-orch merges verifiable too. The gate takes decision text explicitly for approvals and answers, and returns the merge note it audits. Only successful owner-proven entries carry the exact text, alert ID and proof.
- GBrain context: `projects/mybuddy`. Deferred to the lead: review this PR and apply the repo’s merge gates. T2 and T5 remain separate.

**Verification** · `bun install`, `bun run ci` and `git diff --check` passed after cleanup. CI summary: `348 pass; tsc clean`. GitHub Contents GET confirmed HTTP 200 for a present config and 404 for a missing path.

# Notes for 0033

- 2026-12-31 — **T1: the contract with the kit is agreed.** Once T1 is live, `orch-gate` will require `merge: {repo, pr, sha}` from `buddy-verify`, compare all three with the PR and its full head (repo without case), and treat a missing or malformed field as no approval. So in T1:
  - return `merge` only when `verified` is true
  - take repo, PR and SHA from the stored alert, never from a reply's text
  - test that a denial and a free-text reply that quote the approval wording both come back without `merge`
  - put one sample output with made-up values in the return handoff

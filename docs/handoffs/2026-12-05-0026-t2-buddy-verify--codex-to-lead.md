# Handoff — 0026-t2 buddy verify (codex → lead)

- Date — 2026-12-05
- Type — return
- Ledger — 0026-t2 · [Spec](../specs/0026-relay-trust.md) · [Plan](../plans/0026-relay-trust.md) · [Dispatch](2026-12-05-0026-t2-buddy-verify--lead-to-codex.md)
- Branch — `orch/0026-t2-buddy-verify`
- Worktree — `/home/shaun/.t3/worktrees/mybuddy/t3-8c093dcd-5d0983697075da77`
- PR — [draft PR for this branch](https://github.com/pepperhorn/mybuddy/pulls?q=is%3Apr+head%3Aorch%2F0026-t2-buddy-verify)
- Base — `8a9a11e` · implementation — `b86de5a`
- Port — none
- Status — implementation done

## Goal and scope

`buddy verify` checks a received marker against Mybuddy's local audit log for the exact T3 thread. Changes are limited to `src/commands/verify.ts`, `tests/commands/verify.test.ts`, the README verification section, and both T2 handoffs. Core, gate, inbound, prompts, and the ledger are unchanged. The existing launcher works from another working directory without `inf run`.

## Acceptance and verification

- AC5 passes for all three marker forms and five allowed actions. Tests cover wrong-thread, unknown, agent-origin, incomplete and missing-proof records, non-decisions, and command errors.
- The CLI tests run from a temporary directory and compare the audit and state files byte for byte after each call.

```sh
bun install
MYBUDDY_STATE_DIR="$(mktemp -d)" bun run ci
# After push and draft PR creation
MYBUDDY_STATE_DIR="$(mktemp -d)" bun run ci --report
```

```text
357 pass
0 fail
Ran 357 tests across 16 files.
357 pass; tsc clean
```

An initial TypeScript check caught a test tuple type error. The corrected suite passed. The deslop pass removed two non-null assertions and an unused fixture parameter. The full checks passed again.

## Decisions made

- `readAudit` uses the existing audit lock. The verifier does not write the audit or state files.
- Refusals omit the alert ID and decision. An unknown marker returns `at: null`. A match returns the stored timestamp and only returns the optional decision and alert ID if verified and recorded.
- The marker proves a matching audit record. It does not compare that record with the surrounding post. T5 should tell leads to rely on the returned decision when it is present.

## Known gotchas and follow-ups

- GBrain — `projects/mybuddy` describes the audit-origin boundary. The current spec and dispatch set the stricter owner-proof rule used here.
- On the pinned base, the gate records owner proof for the inbound approval path, but its answer and direct merge writers do not set `ownerProven`. Those records still refuse verification. The tests exercise proof-bearing answer and merge records as required. This task leaves the writers unchanged.
- No open questions for T2. T5 remains a separate ph-orch change.

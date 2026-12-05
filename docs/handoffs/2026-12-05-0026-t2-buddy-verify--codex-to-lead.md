# Handoff — 0026-t2 buddy verify (codex → lead)

- Date — 2026-12-05 · type — return · status — round-one findings addressed
- Ledger — 0026-t2 · [Spec](../specs/0026-relay-trust.md) · [Plan](../plans/0026-relay-trust.md) · [Dispatch](2026-12-05-0026-t2-buddy-verify--lead-to-codex.md)
- Branch — `orch/0026-t2-buddy-verify` · base — `8a9a11e`
- Worktree — `/home/shaun/.t3/worktrees/mybuddy/t3-8c093dcd-5d0983697075da77`
- PR — [#30](https://github.com/pepperhorn/mybuddy/pull/30)

## Goal and scope

`bin/buddy-verify` checks a received marker against Mybuddy's local audit log for the exact T3 thread. Changes are limited to the wrapper, `src/commands/verify.ts`, `tests/commands/verify.test.ts`, the README verification section, and both T2 handoffs. Core, gate, inbound, prompts, and the ledger are unchanged.

## Review changes

- The wrapper resolves its checkout before starting Bun and passes `--no-env-file`. An explicit relative `MYBUDDY_STATE_DIR` still resolves from the caller's directory.
- A regression test verifies against an isolated default audit log even when the caller has an environment file pointing to another log and a Bun config that refers to a missing preload.
- Added six malformed-marker cases. If the audit file is absent, the command returns `Unknown audit ID` without creating a state directory or lock. [Round-one review](https://github.com/pepperhorn/mybuddy/pull/30#pullrequestreview-6200527086)

## Acceptance and verification

AC5 passes for all three marker forms and five allowed actions. Tests cover every refusal and compare both data files byte for byte.

```sh
bun install
MYBUDDY_STATE_DIR="$(mktemp -d)" bun run ci
# After push and draft PR creation
MYBUDDY_STATE_DIR="$(mktemp -d)" bun run ci --report
```

```text
365 pass, 0 fail across 16 files
tsc clean
```

## Decisions and follow-ups

- `readAudit` keeps its existing lock for present logs. The verifier does not change the audit or state files.
- T5 should document `~/.t3/projects/mybuddy/bin/buddy-verify` and tell leads to use the returned decision. A verified marker does not confirm the surrounding post text.
- GBrain — `projects/mybuddy` describes the audit-origin boundary. The current spec and dispatch set the stricter owner-proof rule used here.
- T3 owns the answer and merge writer changes. The verifier still refuses any record without `ownerProven`.

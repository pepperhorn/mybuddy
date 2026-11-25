# Handoff: 0024 — Strict test setup (codex → lead)

- **Date/type/status:** 2026-11-25 · return · done
- **Ledger:** 0024 · **Spec:** [0001](../specs/0001-thread-supervisor.md) · **Plan:** none
- **Dispatch:** [0024 brief and ack](2026-11-25-0024-test-setup-strict--lead-to-codex.md)
- **Branch:** `orch/0024-test-setup-strict` · **Worktree:** `t3-5ec6b7fc-e89f6e800b23a7b2`
- **Base / implementation:** `2414d3b` / `136d612`
- **PR:** https://github.com/pepperhorn/mybuddy/pull/28

## Scope and acceptance
Only `tests/setup.ts`, its regression tests and fixtures, and the two handoffs changed. Multiline named imports get the existing 30 s timeout and state wrapper. Unsupported test imports and non-`.ts` test modules fail before registration with a path and the expected import. No existing tests, runtime code, CI scripts, or Bun config changed.

## Verification
`bun install && bun run ci` passed twice. Verification tail:
```text
329 pass
0 fail
$ bunx tsc --noEmit
329 pass; tsc clean
```

## Decisions and follow-ups
Test discovery uses the suffixes and `Bun.main` for explicit files. TypeScript parses the named binding and Bun checks for alternate runtime imports. Three negative fixtures run explicitly from a hidden directory with temporary state and HOME. No open questions. GBrain: `[default:projects/mybuddy]`.

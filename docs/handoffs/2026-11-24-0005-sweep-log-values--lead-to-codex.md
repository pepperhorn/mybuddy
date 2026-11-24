# Handoff: 0005 — [quick] Sweep prompt lists the values `buddy log` accepts (lead → codex)

- **Date:** 2026-11-24
- **Type:** quick
- **Ledger:** 0005 · **Spec:** docs/specs/0001-thread-supervisor.md ("Sweep") · **Plan:** none (quick item)
- **Branch:** orch/0005-sweep-log-values · **Worktree:** created by T3
- **PR:** —
- **Base commit:** 18f1e69 (your worktree starts from the docs commit made on top of it)
- **Port (if running a server):** none
- **Status:** closed

## Goal
The second trial sweep (2026-11-24, dry-run) stopped after three minutes: the agent ran `buddy log … --outcome recorded`, which exits 1 because `src/commands/log.ts:15` accepts only `done|would|refused|asked|error`. `prompts/sweep.md` step 6 does not list the values, so the agent guessed. A usage error then counts as a command failure, so the sweep stopped and sent an urgent alert. Make the prompts exact enough that this cannot be guessed wrong.

## Files you own
- `prompts/sweep.md`
- `prompts/inbound.md`
- tests under `tests/` that check prompt text

## Acceptance criteria
1. `prompts/sweep.md` step 6 lists the allowed `--outcome` values for `buddy log` and says which to use for each case the sweep logs: "finished with nothing owed" and "still working, or no actionable change" both use `done`. State that all four of `--saw`, `--did`, `--rule`, `--outcome` are required.
2. Check every other `buddy` invocation in both prompts against the code under `src/commands/` and `src/gate/args.ts`. Wherever a flag takes a fixed set of values (for example `--kind`, `--action`), the prompt lists the set exactly as the code accepts it. Report in your return handoff any invocation in a prompt that the code would reject; fix the prompt, not the code.
3. A test asserts that every `--outcome` value named in `prompts/sweep.md` is accepted by the `buddy log` parser, so the prompt and code cannot drift apart silently.
4. In the main-checkout check at the top of both prompts, say to compare paths after normalising them (resolve symlinks, drop a trailing slash), so a harmless difference in how the task prompt writes the path does not cause a false urgent alert (review of PR #7, https://github.com/pepperhorn/mybuddy/pull/7#pullrequestreview-6033788522).
5. No existing safety rule is weakened or removed. No change under `src/` or `scripts/`. Aim for under 100 changed lines in total, including your handoff.

## Verify with
```sh
bun install
bun test && bunx tsc --noEmit
```

## Receiver ack
Codex will audit the two prompts against the CLI, document the exact accepted values and required log flags, and test the sweep outcomes against the log parser. Both prompts will compare canonical checkout paths and retain their existing safeguards. Scope is the owned prompts, prompt tests, and handoffs. No open questions.

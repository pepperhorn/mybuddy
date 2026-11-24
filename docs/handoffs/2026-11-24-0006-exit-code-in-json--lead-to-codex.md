# Handoff: 0006 — [quick] Exit status survives the secrets wrapper (lead → codex)

- **Date:** 2026-11-24
- **Type:** quick
- **Ledger:** 0006 · **Spec:** docs/specs/0001-thread-supervisor.md ("Sweep", "Inbound") · **Plan:** none (quick item)
- **Branch:** orch/0006-exit-code-in-json · **Worktree:** created by T3
- **PR:** —
- **Base commit:** 38a9080 (your worktree starts from the docs commit made on top of it)
- **Port (if running a server):** none
- **Status:** closed

## Goal
Both prompts tell the agent to branch on the `buddy` exit status: 0 allowed or done, 2 refused, 1 error (stop and send an urgent alert). But every `buddy` command runs under `inf run … --`, and that wrapper turns any non-zero child exit into 1. Measured on this host on 2026-11-24: `inf run … -- bash -c 'exit 2'` exits 1. So an ordinary gate refusal is indistinguishable from a failure. In the third trial sweep the merge gate refused a draft PR (exit 2 in `src/commands/gate.ts`), the agent saw exit 1, and only avoided a false urgent alert by reading the code. `inf` is outside this repo; fix it here.

## Files you own
- `src/cli.ts`
- `prompts/sweep.md`, `prompts/inbound.md`
- `README.md`
- tests under `tests/`

## Acceptance criteria
1. Every `buddy` invocation prints exactly one JSON object that carries the real status as a top-level field `exit` (0, 1 or 2), added in `src/cli.ts` so no command can omit it, including the error path. If a command's own output already has a top-level `exit` key, fail the test suite rather than overwrite it silently. The process exit code is unchanged.
2. Both prompts tell the agent to branch on the JSON `exit` field, not the process status, and say why in one sentence. If the output is not one JSON object with an `exit` of 0, 1 or 2, treat it as exit 1. Every place a prompt says "exits 1", "exit 2", "exit 0" must read consistently with this.
3. Tests cover: a command returning each of 0, 1, 2 shows that value in the JSON; an unknown command and a thrown error give `exit: 1`.
4. README states the contract in one short paragraph.
5. No other behaviour change. No existing safety rule in the prompts is weakened or removed.

## Verify with
```sh
bun install
bun test && bunx tsc --noEmit
```

## Receiver ack

I’ll add the numeric `exit` field to every CLI JSON response, preserve the process status, and make both prompts use the field so a wrapper-masked refusal still follows the refusal path. I’ll document the contract and test all three statuses, unknown commands, thrown errors, and the reserved output field. Work is scoped to the listed files and the two handoffs. No open questions.

GBrain context: `projects/mybuddy`.

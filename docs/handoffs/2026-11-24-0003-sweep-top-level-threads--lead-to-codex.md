# Handoff: 0003 — [quick] Sweep and status cover top-level threads only (lead → codex)

- **Date:** 2026-11-24
- **Type:** quick
- **Ledger:** 0003 · **Spec:** docs/specs/0001-thread-supervisor.md ("Sweep") · **Plan:** none (quick item)
- **Branch:** orch/0003-sweep-top-level-threads · **Worktree:** created by T3
- **PR:** —
- **Base commit:** 4b815cb (your worktree starts from the docs commit made on top of it)
- **Port (if running a server):** none
- **Status:** closed

## Goal
The first trial sweep (2026-11-24, dry-run) listed 254 unsettled threads, of which 246 were child threads of delegated tasks (`parentThreadId` set) and 8 were top-level. The prompt does not exclude children, so the sweep set out to read about 22,000 activity items and would have alerted on subagent threads. A child thread belongs to its parent, which already handles it. The supervisor must look at top-level threads only.

The same run showed two smaller problems, fix them too:
- Each `t3_thread_list` page at `limit: 100` exceeded the tool-output limit (109,481 characters) and was spilled to a file.
- The scheduled task ran in its own T3 worktree, not the main checkout, so it would read a stale `policy.yaml` and prompts after later merges.

## Files you own
- `prompts/sweep.md`
- `prompts/inbound.md`
- `README.md`
- tests under `tests/` that check prompt or README text, if any need updating

## Acceptance criteria
1. `prompts/sweep.md` step 2 lists threads with `includeSubagents: false` and also drops every row whose `parentThreadId` is not null, using T3 metadata. It says why in one sentence. It pages with `limit: 25`.
2. `prompts/inbound.md` `status` uses the same two rules, so `/status` counts top-level threads only.
3. `README.md` setup steps 2 and 3 give the task prompts that are now in use (below), and say the tasks must work in the main checkout by absolute path because T3 runs a scheduled task in its own worktree. README also states that child threads are not supervised.
   - Sweep: "Work in the main Mybuddy checkout at `<absolute path>`, not in this thread's worktree: read prompts/sweep.md and policy.yaml from there and run every command from there. Read and follow prompts/sweep.md. Make no file changes in the checkout."
   - Inbound: the same first sentence for prompts/inbound.md, then the existing three lines ending in `{{body}}`.
4. README setup step 3's filter table no longer lists the secret-token header filter as required; say the T3 webhook URL token authenticates the request and the header filter is optional hardening (it stores the secret in the task definition). Do not change `scripts/setup.ts`.
5. No behaviour change in `src/`.

## Verify with
```sh
bun install
bun test && bunx tsc --noEmit
```

## Receiver ack

I’ll limit sweep and `/status` to top-level threads using the T3 list option
and an explicit metadata check on every page. I’ll update the README task
prompts to use the absolute path of the main checkout and document optional
Telegram header filtering. I’ll keep the edits to the owned prompts, README
and any affected text tests, then run the requested verification and open a
draft PR with a return handoff. No open questions.

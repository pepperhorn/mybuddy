# Handoff: 0015 — [quick] Reconcile markers: the prompt names the separator and the parser accepts spaces (lead → codex)

- **Date:** 2026-11-25
- **Type:** quick
- **Ledger:** 0015 · **Spec:** docs/specs/0001-thread-supervisor.md ("Sweep") · **Plan:** none
- **Branch:** orch/0015-marker-separator · **Worktree:** created by T3
- **PR:** —
- **Base commit:** 4007b2b (your worktree starts from the docs commit made on top of it)
- **Port (if running a server):** none
- **Status:** closed

## Goal
`prompts/sweep.md` step 4 tells the sweep to run `buddy reconcile --thread <threadId> --markers <ids> --position <n>` but never says how to separate several ids. `parseMarkers` (`src/gate/reconcile.ts:7-11`) splits on commas only, so a space-separated list reads as one unknown marker, and an unknown marker pauses the whole supervisor (ledger S16, from the review of PR #8). Close the gap on both sides.

## Files you own
- `prompts/sweep.md` (step 4 only)
- `src/gate/reconcile.ts`: `parseMarkers` only
- the reconcile tests and the sweep prompt test
- your handoff files for key 0015

## Acceptance criteria
1. Step 4 of the prompt says: pass the ids as one argument, comma-separated, in thread order, duplicates kept, without the `[mybuddy #` prefix or the closing bracket; an empty string when there are none; `missing` for a malformed id. Give one worked example with two ids.
2. `parseMarkers` also accepts whitespace (spaces, tabs, newlines) between ids, alone or mixed with commas. Duplicates and order are preserved exactly as today. A leading `#` is still stripped. Nothing else about reconcile changes: an unknown id still pauses.
3. Tests: comma list, space list, mixed, duplicates preserved, empty string, and a test that the prompt's worked example parses to the ids it shows.
4. No existing safety rule in the prompt is weakened. Under 80 changed lines including handoffs.

## Verify with
```sh
bun install
bun test && bunx tsc --noEmit
```

## Known gotchas / decisions already made
- Marker ids are audit entry ids (UUIDs), which contain no whitespace or commas, so the wider split cannot merge or cut an id.
- GBrain: `projects/mybuddy`.

## Receiver ack

I’ll document a single comma-separated `--markers` argument in sweep step 4, and let `parseMarkers` also split on whitespace. Tests will cover the example and preserve marker order, duplicates, and pause-on-unknown behavior. No open questions.

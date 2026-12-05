# Handoff: 0026-t7 — The ph-orch merge-approval relay works in dry run (lead → codex)

- **Date:** 2026-12-05
- **Type:** quick
- **Ledger:** 0026-t7 · **Spec:** docs/specs/0026-relay-trust.md (fix C) · **Plan:** none (quick follow-up)
- **Branch:** orch/0026-t7-phorch-relay-in-dry-run · **Worktree:** created by T3
- **PR:** —
- **Base commit:** e2618de (your worktree starts from the docs commit made on top of it)
- **Port (if running a server):** none
- **Status:** open

## Goal
Shaun decided on 2026-12-05 ("Relay ok in dry run"): dry run keeps blocking Mybuddy's own merges, but an owner-proven merge approval for a ph-orch repo is relayed to the lead even when dry run is on. The relay merges nothing; the lead runs its own gates.

Today `src/commands/gate.ts` (around line 166) adds "dry run: did not relay merge approval" and refuses.

## Files you own
- `src/commands/gate.ts`: the ph-orch branch only
- `src/commands/inbound.ts`: only if a reply string or branch for the ph-orch dry-run case must change
- `tests/gate/**`, `tests/inbound/**`
- your handoff files for key 0026-t7

## Acceptance criteria
1. For a ph-orch repo, a human (owner-proven) merge decision is relayed exactly as when dry run is off, with the same audit entry fields (`ownerProven`, `alertId`, `decision`), the same marker and the same thread text. This holds whether dry run is on or off.
2. Dry run still blocks:
   - every non-ph-orch merge (unchanged);
   - ph-orch `merge:auto` (already refused: the lead merges).
   Tests pin both.
3. A paused supervisor still refuses the relay. Keep whatever the ph-orch path does for `paused` today, and add a test if there isn't one.
4. Remove the dry-run reason from the ph-orch path, and update any Telegram wording that says dry run blocked the relay.
5. `bun run ci` passes, and the change is under 120 changed lines.

## Verify with
```sh
bun install
bun run ci
```

## Known gotchas
- Never call real GitHub, Telegram or T3 in tests.
- After pushing, run `bun run ci --report`.

## Receiver ack

2026-12-05 (Codex). I will let an owner-proven ph-orch merge approval reach the lead in dry run with the same audit fields, marker, and thread text. Mybuddy will still refuse automatic ph-orch merges, direct merges in dry run, and ph-orch relays while paused. I will stay within the listed files and use stubs for GitHub, Telegram, and T3 in tests. No open questions.

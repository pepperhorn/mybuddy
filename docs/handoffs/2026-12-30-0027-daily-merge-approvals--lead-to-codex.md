# Handoff: 0027 — Daily count of merge green lights (lead → codex)

- **Date:** 2026-12-30
- **Type:** quick
- **Ledger:** 0027 · **Spec:** none (quick lane) · **Plan:** none
- **Branch:** orch/0027-daily-merge-approvals · **Worktree:** created by T3
- **PR:** <url once opened>
- **Base commit:** 1e06fa3
- **Status:** closed

## Goal
Shaun asked, in his own words (2026-12-29, verified in the sweep thread): "I'd like you to keep track of how many merge permissions you green light each day." Build a per-day count, by host local date, of the merges Mybuddy green-lit. Shaun can see it in the digest and can list past days on demand. The count comes from what is already on disk (`audit.jsonl` plus `state.alerts`). No new state is needed.

## Context you need
- `src/commands/digest.ts`: the digest builder. It sends only when there is something to report, and the cursor is `digestThroughAuditId`.
- `src/commands/gate.ts`:
  - Owner-approved merge rows use rule `merge:human alert <id>`.
  - Policy merges use `merge:<method>`; the ph-orch path uses `merge:auto`.
  - ph-orch relays are `outcome: "done"`, `did: "relayed merge approval to the lead"`, with `alertId` and `ownerProven: true`.
  - Real merges end in a `done` row after the `asked` "merge attempt" row (around line 228).
  - Dry run writes `would`.
- `src/gate/action.ts:79`: `human:<alertId>` rows (`done`) are approvals that were relayed to a thread for Shaun.
- `src/commands/inbound.ts:165,208`: `inbound.relay` rows, where the owner's Telegram reply is relayed to a thread.
- `src/core/types.ts:46`: alert `kind` is `question | approval | merge | attention`. Some merge asks were stored as `approval` or `attention`.

## Definitions (use these exactly)
A **green light** is one of the following:
1. **Policy merge:** a gate row with outcome `done` whose rule starts with `merge:` but not `merge:human`, and which records an actual merge, not a refusal or a relay. Dedupe by repo#number@headSha.
2. **Owner-approved merge:** a distinct alert id where any of these holds:
   - (a) a gate row with outcome `done` and rule `merge:human alert <id>`, either merged or relayed to the lead;
   - (b) a `human:<id>` row with outcome `done` whose alert is a merge ask;
   - (c) an `inbound.relay` row with outcome `done` that names an alert which is a merge ask and is relayed as approval, not denial.

   An alert is a **merge ask** when `kind === "merge"`, or when its stored title or question text matches `/\bmerg/i`. Count each alert once, on the local date of its first qualifying row.

Dry-run `would` rows are not counted. Use the host timezone (`Intl` / `Date` local time) for the day boundary.

## Scope
- **In:**
  - A new command `buddy approvals [--days N]` (default 14, max 90). It returns JSON `{ days: [{ date, total, policy, owner }], note }` for the last N local days, newest first, including zero days.
  - The digest gets one line whenever it sends: `Merge green lights — today so far: X (P by policy, O approved by you); yesterday: Y`.
  - A fixed note, in both the command and the digest, saying that merges approved directly in a T3 thread aren't counted.
- **Out:**
  - Sending a digest only because of this line.
  - Any new state field.
  - Telegram commands.
  - Changing gate or inbound behaviour.
- **Files you own:**
  - `src/commands/digest.ts`
  - a new `src/commands/approvals.ts`, which can hold the shared counting helper
  - the command registration in `src/cli.ts`
  - `tests/commands/approvals.test.ts` (new)
  - the digest test file (find it under `tests/`)
  - `README.md` (one usage line)
  - `prompts/sweep.md`: only if the sweep needs a line to answer "how many today" with `buddy approvals`
  - your own handoff files for 0027
- **Do not touch:**
  - gate, inbound, action, audit, types
  - `bin/buddy-verify`
  - the ledger

## Acceptance criteria
- [ ] AC1: `buddy approvals` counts green lights per local day as defined above.
  - Dedupe: an alert with both a `human:` row and an `inbound.relay` row counts once. A merge retried after an error counts once.
  - Refused, `would`, `asked` and `error` rows don't count.
- [ ] AC2: `--days N` works. Bad values, such as 0, more than 90, or a non-number, give a usage error, not a crash.
- [ ] AC3: When the digest sends, it includes the green-lights line and the note. The digest still doesn't send when there is nothing else to report.
- [ ] AC4: Day boundaries follow the host timezone. Add a test that fixes `TZ` (for example `Australia/Sydney`) with rows on either side of local midnight.
- [ ] AC5: Tests use a temp `MYBUDDY_STATE_DIR` and `HOME`, never the real state folder.
- [ ] AC6: `bun run ci` passes.

## Verify with
```bash
bun run ci
MYBUDDY_STATE_DIR=$(mktemp -d) bin/buddy approvals --days 3   # empty state → 3 zero days + note
```

## Known gotchas / decisions already made
- Command handlers return `{ exit, out }`. `exit` must not be a key inside `out`.
- The digest has a Telegram length limit (`TELEGRAM_TEXT_LIMIT`). Put the new line before the decision lines so it never gets truncated away.
- Risk is low or med and two-way. Shaun requested it, so the lead merges it once the review is green.

## Open questions
None. If the audit rows don't let you tell an `inbound.relay` approval from a denial, or tell which alert a row is for, count only what you can prove. Say what you left out in the return handoff.

---
## Receiver ack

I’ll count successful policy merges and owner merge approvals from the existing audit and alert records, using the first qualifying event and its host-local date. I’ll expose the counts through `buddy approvals` and through digests that already have something to report. I’ll keep changes within the owned files and verify with temporary state and home directories.

No open questions. I’ll document any audit records that lack enough evidence to count.

---
## Return (implementer → lead; fill in when done, or in a separate …-to-lead.md)

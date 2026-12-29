# Handoff for 0027 · Daily merge green lights · Codex to lead

- **Date** 2026-12-30
- **Type** Return
- **Outcome** Done
- **Dispatch and acceptance criteria** [0027 dispatch handoff](2026-12-30-0027-daily-merge-approvals--lead-to-codex.md)
- **Branch** `orch/0027-daily-merge-approvals` in the assigned T3 worktree
- **Draft PR** [Find the PR by its head branch](https://github.com/pepperhorn/mybuddy/pulls?q=is%3Apr+head%3Aorch%2F0027-daily-merge-approvals)
- **Commits** `17b610d` acknowledges the dispatch. `da82742` implements and tests it.

## Goal and scope

`buddy approvals [--days N]` reports daily merge green lights from the existing audit and alerts. Digests show today and yesterday when a dry-run decision or sweep closure already warrants a send. Both surfaces include the note about direct T3 approvals.

The scope audit covers the README usage line, the approvals and digest commands, their tests, and the two handoffs. The CLI already discovers command modules by name. Gate, inbound, alert state, and the sweep prompt needed no changes.

## Proof of done

- **AC1 passed.** The CLI fixture returned 5 (2 policy and 3 owner) after the local boundary and 3 (1 policy and 2 owner) before it. It covers a failed attempt followed by a successful retry, duplicate success rows, a different head on the same PR, and the same head on a different PR. An owner alert present in both the gate and Telegram audit was counted once on its first qualifying day. The fixture excludes non-merge asks, denials, free-form relays, and rows with `would`, `asked`, `refused`, or `error` outcomes.
- **AC2 passed.** The CLI returned 14 days by default and honored 1, 3, and 90. Invalid values, missing or duplicate values, and unknown flags returned usage errors. A direct `bin/buddy approvals --days 3` run on empty state returned three zero days, newest first, and the note.
- **AC3 passed.** The digest fixture kept the sender idle when the audit contained only green lights. A new dry-run row triggered a send with 2 green lights (1 policy and 1 owner) and the note. After a simulated send failure, the retry sent once, and a later digest kept the daily total while advancing the dry-run cursor. The overflow fixture kept the message within 4,096 characters and counted omitted decisions once.
- **AC4 passed.** The CLI fixture set `TZ=Etc/GMT-10` and put rows 1 ms apart on either side of 14:00 UTC. The rows landed on separate host-local dates.
- **AC5 passed.** CLI subprocesses and CI used temporary `MYBUDDY_STATE_DIR` and `HOME`. Digest tests used a stub Telegram sender and temporary state.
- **AC6 passed.** `bun run ci` passed 400 tests and type checking after the orch-deslop pass. The cleanup flattened the audit classification branches and removed a redundant origin check. `git diff --check main...HEAD` passed.

The added CLI assertions on base `3111c09` returned `Unknown command`, and the changed digest assertion failed at the missing summary. Both passed with the candidate. The CLI was exercised through `bin/buddy` and the digest through its command handler with an injected sender.

## Verify with

```bash
fixture=$(mktemp -d)
mkdir "$fixture/home" "$fixture/state"
HOME="$fixture/home" MYBUDDY_STATE_DIR="$fixture/state" bun run ci
HOME="$fixture/home" MYBUDDY_STATE_DIR="$fixture/state" bin/buddy approvals --days 3
```

## Decisions made

- A policy merge needs the gate's successful completion label and its recorded PR identity. Deduplication uses the head as recorded in `saw`, which the current gate abbreviates to seven characters. Rows without gate provenance or a usable PR identity are excluded.
- The Telegram `relay owner recommendation` Yes path supplies approval evidence. Older rows can recover the alert ID from the fixed `Telegram yes for #…` field. Free-form owner messages and rows with no attributable merge ask are excluded. Direct T3 approvals remain outside the source data.
- The digest reads the full audit for the daily totals and the existing cursor for send eligibility. The closure title cap is 70 characters, down from 80, to leave room for the summary and note.

## Known gotchas and open questions

GBrain `decisions/mybuddy-verified-relays` records that a ph-orch relay can carry the owner's merge approval even in dry-run mode. The report counts the completed relay as the owner's green light. Live Telegram delivery was outside the fixture verification. No open implementation questions.

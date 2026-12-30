# Handoff: 0032 — README for newcomers, operating detail in its own page (lead → codex)

- **Date:** 2026-12-31
- **Type:** quick
- **Ledger:** 0032 · **Spec:** none · **Plan:** none
- **Branch:** orch/0032-readme · **Worktree:** created by T3
- **Base commit:** 3cac6c2 · **PR base:** main
- **Port (if running a server):** none
- **Lead thread:** given in the brief
- **Bulletin:** `docs/handoffs/0032-notes.md` on the main branch. Missing means no notes yet
- **Status:** open

## Goal
The repository is now public. Rewrite `README.md` for someone who has never seen the project, and move the long operating detail to `docs/operations.md` without losing any of it. This is a docs-only change.

**The README covers, in an order that suits a newcomer:**
- what Mybuddy is, and what it is not
- how a sweep, an alert and a reply work
- requirements and a quick start
- `policy.yaml`: every setting with its real default, and what the checked-in file sets
- the commands, including `buddy approvals`
- the safety limits, including the two points under "Limits" today
- the current status. Read it from `policy.yaml`: the checked-in policy is in dry run. Say what still takes effect in dry run
- how it relates to [ph-orch](https://github.com/pepperhorn/ph-orch): in repos that use it, the repo's lead merges and Mybuddy only passes the owner's approval on
- the `buddy-verify` section ("Verifying a Mybuddy post"). Keep it in the README under the same heading: ph-orch refers to it

**`docs/operations.md` takes** "Initial production setup", "Rollout and recovery" with "Recover from a bad marker", "State and audit", and any other long operating detail. The README links to it.

## Scope
- **In:** `README.md`, `docs/operations.md`, and in `tests/inbound/prompts.test.ts` only the file that a README check reads
- **Out:** code, prompts, `policy.yaml`, other tests, a LICENSE file (don't add one or name a license: the owner is choosing), and features that aren't on `main`
- **Files you own:** `README.md`, `docs/operations.md`, the four README checks in `tests/inbound/prompts.test.ts`, and your own 0032 handoff files

## Acceptance criteria
- [ ] AC1: every topic above is in the README, and someone without prior knowledge can follow the quick start as far as a read-only `state status`
- [ ] AC2: every command, flag, default, exit code and setting named in either file matches the code on this branch. List in the return handoff where you checked each one (`src/commands/*`, `src/core/policy.ts`, `policy.yaml`, `bin/`, `scripts/`)
- [ ] AC3: nothing from today's README is lost. The return handoff maps each old section to its new place, and names any sentence you dropped because the code contradicts it
- [ ] AC4: the real Infisical project id is replaced by `<project-id>`, and "the owner" replaces the owner's name
- [ ] AC5: neither file has a private project name, hostname, tailnet address, account id or thread id. The same goes for your handoff, commits and PR body
- [ ] AC6: every relative link and anchor resolves

## Verify with
```bash
bun run ci
grep -nE '[0-9a-f]{8}-[0-9a-f]{4}-|\.ts\.net|Shaun' README.md docs/operations.md   # AC4, AC5: prints nothing
```
AC2: run each read-only command you document with `MYBUDDY_STATE_DIR=$(mktemp -d)`. Never send a Telegram message, register a webhook or touch the live state in `~/.local/state/mybuddy`.

## Known gotchas / decisions already made
- Four tests in `tests/inbound/prompts.test.ts` read `README.md`. Two check setup and marker recovery, which move: point those at `docs/operations.md`. Two check `## Limits`: keep that heading in the README. Don't loosen any assertion.
- `buddy` has no help command. Each command prints one JSON object with a numeric `exit`.
- Mybuddy runs live from the main checkout, so work only in your worktree.
- The Telegram variables come from the environment. Name the variables, never a value.
- GBrain: nothing that changes this task (page read: `projects/mybuddy`).

## Open questions
None.

---
## Receiver ack

I will rewrite the README for first-time readers, move the operating procedures into `docs/operations.md`, and update the two tests that read those procedures. I will verify the documented commands against fresh temporary state and check the public text for private identifiers.

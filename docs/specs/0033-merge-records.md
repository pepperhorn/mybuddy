# 0033 — Merge alerts from the kit's gate records

- **Status:** draft
- **Ledger:** 0033 · **Plan:** ../plans/0033-merge-records.md
- **Author:** lead · **Date:** 2026-12-31
- **Autonomy:** gated
- **Requirements:** ph-orch `docs/specs/kit-v14.md` §F and its last two acceptance criteria, approved by the owner on 2026-12-30. Record and event formats: `docs/plans/kit-v14.md` ("Shared names", "Settled during wave 1") and `scripts/orch-gate`, all in [ph-orch](https://github.com/pepperhorn/ph-orch) at `995b520`

## Problem

In ph-orch repos the lead merges, and since kit v14 `orch-gate` decides which merges need the owner. It writes the decision to one comment on the PR, the **gate record**. Mybuddy can't read it, which causes four problems:

1. Mybuddy only alerts when the thread's text asks for a merge. An unchanged thread is never looked at again.
2. `orch-ledger` sends plain text, which can't be approved by replying.
3. A new alert on a thread resolves every other alert there (`src/commands/notify.ts`, `notifyAlert`). A lead with two PRs can lose one approval without anyone noticing.
4. A lead that never runs its gate stalls, and nobody hears about it.

## Goals

- G1. The owner approves a ph-orch merge by replying to one alert, built from the gate record.
- G2. That alert goes out once per PR and head, also from a thread with no new activity.
- G3. A stalled lead gets one prompt per head to run its gate. This ships switched off.
- G4. The digest shows what merged without the owner, and what was refused, reverted or stopped.

## Non-goals

- Mybuddy doesn't merge, review or rate ph-orch PRs, and never writes a gate record or event.
- No change to who counts as the owner, to alert codes, or to what an approval authorises. The lead still runs its own gate.
- No change to how non-ph-orch PRs are merged. `merge: ask` for those is a separate item (0034).
- No Telegram command for the new switch. It is a line in `policy.yaml`.

## Behaviour

### A. Reading a record

- A record is a PR comment **by the authenticated account** (`viewerDidAuthor`) that starts with `<!-- ph-orch:gate v1 -->`. The repo is public, so anyone can post a look-alike. Those are ignored and never make a record unreadable.
- It counts as **current** only if all of this holds: there is exactly one, its last fenced `json` block parses, `v` is 1, `repo` (compared without case) and `pr` match, `decision` is one of `allowed`, `human`, `not-ready` and `stopped`, `input` is an object, and `sha` equals the PR's head.
- Anything else is **no current record**: missing, for an older head, malformed, or more than one. That is never read as approval or refusal.
- The head is read before and after the comments. If it moved, nothing is decided in this sweep.
- Text from a record is data. It is flattened to one line, shortened and stripped of anything that looks like an alert code before it goes into an alert.

### B. The merge alert

`buddy alert merge --pr <url> --thread <id> --project <name>` reads the PR and its record, and sends the alert itself. The sweep doesn't write its text.

It alerts when all of these are true:
- the PR is open and targets the default branch, in a repo with `.ph-orch.json` there
- its current record says `human` or `stopped`
- no merge alert for that PR and head has ever been made, in any thread and with any status

This holds for **every value of `AUTO_MERGE`**. The kit's text limits it to `policy` repos and keeps today's alerts elsewhere. But once `buddy supports merge-records` succeeds, `orch-ledger` stays silent for any repo whose record says `human` or `stopped`, and its playbook then lets the lead not ask in the thread. A `small` repo would get no alert at all.

**The text** has the PR number, title and link, the short head, door, risk with its score, the reasons as the record words them, and any checks still running. For `stopped` it adds that a yes approves this merge only and doesn't clear the stop. It has no `Recommend:` line, because a record has no recommendation.

**The reply** works as for today's ph-orch merge alerts. A yes checks the alert code, the PR and the head, then relays `… approves merging PR #N at head <sha7> …`, which `buddy-verify` confirms and `orch-gate` accepts. If the head has moved, the yes is refused and says so.

**The result** is `alerted` (with `sent` or `held`), `already-asked` or `none` with a reason, all with exit 0. `none` also says whether an explicit request in the thread may still get today's alert (`askAlert`):

| Repo and record | `askAlert` |
|---|---|
| `AUTO_MERGE` is `policy`, current record says `allowed` or `not-ready` | no |
| `AUTO_MERGE` is `policy`, no current record, prompting is on | no, because C covers it |
| anything else | yes, as today |

If GitHub can't be read, the result is exit 2 and nothing is claimed, so the next sweep tries again. If Telegram refuses the message, it is exit 1 and nothing is claimed.

### C. Prompting a stalled lead

`buddy gate prompt --pr <url> --thread <id> --project <name>` decides whether to prompt. It prompts when all of these are true:
- `prompt_leads` is `true` in `policy.yaml`. It is a new top-level key, `false` by default and in the checked-in file. It doesn't depend on `dry_run`
- the supervisor isn't paused
- the PR passes the first rule in B, and the repo's `kitVersion` is v14 or later. An older kit has no gate to run
- the newest review by the authenticated account, on the current head, whose first line is a `Verdict:`, says `approve`, and GitHub doesn't show it as dismissed
- the PR's last update on GitHub is at least 20 minutes old
- the record isn't a current `human` or `stopped`. Missing, `allowed` and `not-ready` all count, except a current `not-ready` whose only reason is `checks-pending` while a check is still pending
- this PR and head were never prompted before, in any thread

It writes an audit entry with the PR and head **first**, then returns a marker and the text to post: `PR #N looks ready at head <sha7>. Run your merge gate.` The entry isn't an owner decision:
- `reconcile` accepts its marker once, in its own thread, like any other gate marker
- `buddy-verify` refuses it
- it doesn't count towards `auto_cap`, and it authorises nothing

**Fallback.** If a prompted PR is still open at the same head an hour later with no current record, `buddy alert merge` sends the merge alert anyway. It says that the lead was prompted and no gate record appeared. It uses the same key, so a later record for that head doesn't alert again. This also holds if prompting has been switched off since.

### D. One alert, and it stays answerable

- **The key** is the PR and head. `buddy notify --action merge` uses it as well, so the two paths never both alert.
- **Merge alerts stand on their own.** A new alert on the thread no longer resolves an open merge alert, and a merge alert resolves nothing but older merge alerts for the same PR.
- An alert built by `buddy alert merge` can't be closed as `handled`, because a message about something else in the lead's thread would otherwise end the owner's only chance to reply. It closes when GitHub shows the PR merged, closed or at another head, or when the owner answers. Other alerts close as today.
- After a no, the PR isn't raised again until its head moves.
- Quiet hours, the single reminder and snoozing work as for other alerts.

### E. The sweep

- For **every** eligible thread with linked PRs, unchanged ones included, the sweep runs `buddy alert merge` for each open one. On `none`, it runs `buddy gate prompt` if prompting is on, and posts the returned text with its marker. It skips threads whose position is `inconsistent`.
- If several eligible threads link the same PR, it uses the one in that repo's T3 project, then the most recently updated.
- **Mybuddy's own project** stays excluded from everything except these merge alerts and closing them. Without that exception, `orch-ledger` would stay silent there and nobody would be told. The sweep and inbound threads stay excluded. It is never prompted.
- For ph-orch PRs the sweep no longer runs `buddy gate merge`, which always refuses them.
- One exit 2 for an unreadable PR skips that PR. A second in the same run stops the sweep with the usual urgent alert.

### F. `buddy supports <feature>`

`buddy supports merge-records` exits 0. It exits 2 for an unknown feature, and also **while the supervisor is paused**: no sweep would send the alert, so `orch-ledger` should send its own. It needs no secrets or network, takes no lock, and answers well within the 5 seconds `orch-ledger` allows.

### G. The digest

For each repo where the sweep has seen a v14 gate, the digest adds what happened since the previous digest:
- PRs merged with a `policy` authorisation, by repo and number
- gate refusals, counted by reason code, from records written in that time
- merged PRs whose body has a `Reverts: #<n>` line
- repos that are stopped now: a merged PR with a `policy` authorisation has a failed, interrupted, unreadable or missing verify and isn't in `AUTO_MERGE_RESUMED`, or three such PRs were reverted within 30 days. A merge from the last hour with no verify yet isn't listed

`orch-gate` still decides what is stopped. The digest only reports it, and says so for a repo it couldn't read. Sections with nothing in them are left out, and the whole message stays within Telegram's limit.

## Constraints

- **Expected tripwire: permissions.** This changes the owner's approval path and alert rules, so it is `high` risk and the owner decides each merge.
- **Merging is deploying.** The live tasks run from the main checkout, so once `main` is pulled there, the next sweep uses the new code and prompt. Nothing is restarted, and no test message goes to the owner without asking.
- State and audit files stay readable both ways. New code loads today's files, and today's code loads files that the new code wrote, so a revert is safe. The audit log's `action` list is a closed set in today's code, so a prompt entry must not add a value to it.
- Everything Mybuddy decides from GitHub is fail-closed: what it can't read is never an approval.
- No new dependency. Bun stays. Verify with `bun run ci`.
- The repository is public: no private project names, hosts, account ids or thread contents in fixtures, docs or PRs.

## Acceptance criteria

- [ ] **AC1** — A fixture record in the exact format `orch-gate` writes, saying `human` or `stopped` for the current head, produces one alert with door, risk, reasons and link. `allowed` and `not-ready` produce none.
- [ ] **AC2** — A record is ignored if it is by another account, for another head, repo or PR, malformed or duplicated. A look-alike by another account beside a valid record changes nothing.
- [ ] **AC3** — A `y` reply to that alert relays an approval that `buddy-verify` confirms for that thread, and whose text passes `orch-gate`'s own pattern. After the head moves, the same reply is refused.
- [ ] **AC4** — A second sweep, another thread, `buddy notify --action merge` and a resolved, declined or snoozed alert all produce no second alert for the same PR and head. A new head does.
- [ ] **AC5** — Two PRs on one thread, and a question alert after a merge alert, all stay open and answerable. A failed Telegram send leaves the PR to be alerted by the next sweep.
- [ ] **AC6** — `buddy alert close --reason handled` refuses an alert built by `buddy alert merge`. `merged`, `closed` and `superseded` close it.
- [ ] **AC7** — `buddy supports merge-records` exits 0 without secrets, 2 when paused, and 2 for an unknown feature.
- [ ] **AC8** — With `prompt_leads` missing or `false`, nothing is prompted. With `true`, a stalled PR is prompted once per head, in dry run too and in an unchanged thread. Each condition in C has a test that fails without it.
- [ ] **AC9** — `reconcile` accepts a prompt marker in its own thread once, and refuses it in another thread. `buddy-verify` refuses it.
- [ ] **AC10** — An hour after a prompt with no current record, one alert goes out, and a record that appears later for that head adds none.
- [ ] **AC11** — State and audit files written by the new code load in the code from before the change, prompt entries included.
- [ ] **AC12** — The digest shows each line in G from fixtures, omits empty ones, names a repo it couldn't read, and fits the limit at full width.
- [ ] **AC13** — `prompts/sweep.md` carries section E, and tests pin its commands and exceptions.
- [ ] **AC14** — No code path posts, edits or deletes a PR comment. A test's fake `gh` refuses any write.
- [ ] **AC15** — `bun run ci` passes on `main` after each merge.

## Open questions

None.

# 0033 — Merge alerts from the kit's gate records

- **Status:** draft, revised after spec review round 3
- **Ledger:** 0033 · **Plan:** ../plans/0033-merge-records.md
- **Author:** lead · **Date:** 2026-12-31
- **Autonomy:** gated
- **Requirements:** ph-orch `docs/specs/kit-v14.md` §F and its last two acceptance criteria, approved by the owner on 2026-12-30. Record and event formats: `docs/plans/kit-v14.md` ("Shared names", "Settled during wave 1") and `scripts/orch-gate`, all in [ph-orch](https://github.com/pepperhorn/ph-orch) at `995b520`

## Problem

In ph-orch repos the lead merges, and since kit v14 `orch-gate` decides which merges need the owner. It writes the decision to one comment on the PR, the **gate record**. Mybuddy can't read it, which causes five problems:

1. Mybuddy only alerts when the thread's text asks for a merge. An unchanged thread is never looked at again.
2. `orch-ledger` sends plain text, which can't be approved by replying.
3. A new alert on a thread resolves every other alert there (`src/commands/notify.ts`, `notifyAlert`). A lead with two PRs can lose one approval without anyone noticing.
4. A lead that never runs its gate stalls, and nobody hears about it.
5. **The proof of an approval is loose.** The relayed text has a 7-character SHA and no repository. `buddy-verify` also confirms denials and free-text replies, and `orch-gate` only searches the confirmed text for approval wording. A PR title or a reply that contains that wording could pass as an approval.

## Goals

- G1. The owner approves a ph-orch merge by replying to one alert, built from the gate record.
- G2. That alert goes out once per PR and head, also when no thread has new activity.
- G3. Wherever `orch-ledger` stays silent because Mybuddy supports records, the owner still hears about the wait.
- G4. Only the owner's yes to that alert proves a merge approval, for that PR and full SHA in that thread. The repo is part of the proof too, and binds once the kit checks it (E).
- G5. A stalled lead gets one prompt per head to run its gate. This ships switched off.
- G6. The digest shows what merged without the owner, and what was refused, reverted or stopped.

## Non-goals

- Mybuddy doesn't merge, review or rate ph-orch PRs, and never writes a gate record or event.
- No change to who counts as the owner or to alert codes. The lead still runs its own gate.
- No change to how non-ph-orch PRs are merged. `merge: ask` for those is a separate item (0034).
- No Telegram command for the new switch. It is a line in `policy.yaml`.

## Behaviour

### A. Reading GitHub

- A **record** is a PR comment by the authenticated account (`viewerDidAuthor`) that starts with `<!-- ph-orch:gate v1 -->`. An **event** is the same with `<!-- ph-orch:gate-event v1 -->`. The repos are public, so anyone can post a look-alike. Those are ignored, and never make a record unreadable.
- A record is **current** only if all of this holds: there is exactly one, its last fenced `json` block parses, `v` is 1, `repo` (compared without case) and `pr` match, `decision` is one of `allowed`, `human`, `not-ready` and `stopped`, `input` is an object, and `sha` equals the PR's head.
- Anything else is **no current record**: missing, for an older head, malformed, or more than one.
- Comments and reviews are read to the last page. A page that fails or has an unexpected shape makes the PR **unreadable**, which is not the same as having no record. Nothing is decided for an unreadable PR in that sweep.
- The head is read before and after. If it moved, the PR counts as unreadable.
- Text from GitHub, titles and check names included, is data. Before it goes into an alert it is flattened to one line, shortened, and stripped of control characters and of anything that looks like an alert code or a Mybuddy marker.

### B. Finding the PRs, and the lead's thread

`buddy alert merge --list` searches GitHub for every open PR that the authenticated account has commented on, whoever opened it and whatever T3 shows. Every gate record is such a comment, so adopted PRs are found too. It returns those whose current record says `human` or `stopped` and that aren't claimed yet (D). Nothing else is filtered out, because `orch-ledger` stays silent on the record alone. It also names PRs it couldn't read. The sweep runs it once per sweep, so the usual result is an empty list.

For each PR in the list, the sweep looks for the **lead's thread**: a top-level thread that links this PR, belongs to that repo's T3 project and works in its main checkout. Archived threads don't count. Settled, snoozed, `inconsistent` and Mybuddy's own project's threads do, and so do projects in `ignore_projects`: `orch-ledger` stays silent there too.

- **Exactly one, the PR targets the default branch, and `.ph-orch.json` is there:** `buddy alert merge --pr <url> --thread <id> --project <name>` sends the alert.
- **Anything else:** the same command with `--no-thread` sends a **notice** with the same content and the reason. It can't be approved by replying, and says to decide in the lead's own thread. Guessing would pass the approval to a thread whose lead can't use it. The first form refuses a PR with another base or without `.ph-orch.json`, so the sweep then sends the notice.

### C. The alert

The command reads the PR and its record again and writes the text itself: PR number, title and link, the short head, door, risk with its score, the reasons as the record words them, and any checks still running. An unrated door, score or check is shown as `not rated`. For `stopped` it adds that a yes approves this merge only and doesn't clear the stop. It has no `Recommend:` line, because a record has no recommendation.

This holds for **every value of `AUTO_MERGE`**. The kit's §F limits it to `policy` repos and keeps today's alerts elsewhere. But `orch-ledger` stays silent for any repo whose record says `human` or `stopped`, so a `small` or `off` repo could get no alert at all. The ph-orch lead confirmed that the kit stays as it is.

**When the lead asks in its thread** and the record doesn't say `human` or `stopped`, for example for a revert, the sweep runs the same command with `--asked "<what the lead asks>"`. It then alerts whatever the record says, and shows both. This replaces `buddy gate merge` and `buddy notify --action merge` for ph-orch PRs, so there is one way to make these alerts. `notify --action merge` stays for other repos.

**Results:** `alerted` (with `sent` or `held`), `already-asked`, or `none` with a reason, all with exit 0 and the PR's full head SHA. An unreadable PR is exit 2 and a failed send is exit 1. Neither claims anything, so the next sweep tries again. For `--asked`, the sweep also leaves the thread's `lastPosition` where it was, or an unchanged thread would never be tried again. A send that failed without a clear answer may have arrived, and then the owner gets a second message. The first can't approve anything, because its code was never saved.

### D. One alert, and it stays answerable

- **The claim** is the repo, PR and full head SHA, across all threads. An alert or notice holds it while open or snoozed, and after the owner answered yes or no. One closed for another reason doesn't hold it, so a PR that is closed and reopened at the same head can alert again. Merge alerts resolved before this change don't hold it either.
- The claim is checked, and older alerts for the same PR are superseded, inside the state lock, after a fresh read of the PR's head there. Two overlapping sweeps therefore send one alert, and a late one can't replace a newer one.
- **Merge alerts stand on their own.** Another alert on the thread no longer resolves an open merge alert, and a merge alert resolves only older ones for the same PR.
- An alert made by `buddy alert merge` can't be closed as `handled`, because a message about something else in the lead's thread would otherwise end the owner's only chance to reply. It closes when GitHub shows the PR merged, closed or at another head, or when the owner answers.
- After a no, the PR isn't raised again until its head moves.
- Quiet hours, the single reminder and snoozing work as for other alerts.

### E. The owner's yes

- The alert is **for relay only**. A yes to it never merges, whatever the repo looks like by then. It stores its head as `relay:<sha40>`, which the code from before this change never takes for a PR's head. After a revert, a yes to an open alert is therefore refused, not merged. It is refused if the head moved, the PR isn't open, the base isn't the default branch any more, or `.ph-orch.json` is gone.
- The relayed text has the **full** SHA and the repo: `… approves merging PR #N at head <sha40> in <owner>/<name> …`. `orch-gate` at `995b520` already accepts that form.
- `buddy-verify` adds `merge: {repo, pr, sha}` for such an approval and for nothing else. The field comes from the alert, never from a reply's text, and is stored with the decision. Every confirmed decision **without** a stored, valid `merge` field has any wording broken up that `orch-gate` would read as a merge approval. That covers denials, free text, go-aheads and answers, and also merge approvals from before this change, which have only 7 characters of the SHA. Those stay readable, but a merge needs a fresh yes.
- **One gap stays until the kit closes it.** `orch-gate` at `995b520` reads only the text, so it doesn't compare the repo. An approval could count for another repo only if that repo has the same PR number at the same full SHA, and the same thread leads both. The ph-orch lead is asked to compare repo, PR and SHA with the `merge` field. Nothing here waits for that.

### F. `buddy supports <feature>`

`buddy supports merge-records` exits 0 only while Mybuddy can really take over the alert. It exits 2 for an unknown feature, while the supervisor is paused, and when no sweep has completed `buddy alert merge --list` in the last 30 minutes. `orch-ledger` then sends its own message. It needs no secrets or network, takes no lock, and answers well within the 5 seconds `orch-ledger` allows.

**Two messages are possible, and accepted.** If `orch-ledger` sent its plain text because of one of these cases, the sweep still sends the alert that can be answered once it can. Mybuddy's own alert still goes out once.

### G. Prompting a stalled lead

`buddy gate prompt --pr <url> --thread <id> --project <name>` decides whether to prompt. It prompts when all of these are true:
- `prompt_leads` is `true` in `policy.yaml`. It is a new top-level key, `false` by default and in the checked-in file. It doesn't depend on `dry_run`
- the supervisor isn't paused. The sweep calls it only for the lead's thread by the rule in B, because the command can't check that itself. Mybuddy's own project and `ignore_projects` are never prompted
- the PR is open and targets the default branch, and the repo's `kitVersion` there is v14 or later. An older kit has no gate to run
- the newest review by the authenticated account that starts with a `Verdict:` line is on the current head, says `approve`, and is in state `APPROVED` or `COMMENTED`
- the PR's last update on GitHub is at least 20 minutes old
- the record isn't a current `human` or `stopped`. Missing, `allowed` and `not-ready` all count, except a current `not-ready` whose only reason is `checks-pending` while a check is still pending
- this PR and head were never prompted before, in any thread

While prompting is on, `buddy alert merge --list` also searches open PRs that the authenticated account opened or reviewed, and returns the candidates for this.

It writes an audit entry with the repo, PR, head and time **first**, then returns a marker and the text to post: `PR #N looks ready at head <sha7>. Run your merge gate. This is not an approval.` If the post fails or is uncertain, the sweep stops with its urgent alert, as for any thread message. That head isn't prompted again, and the fallback below covers it.

**The entry must be safe for the code from before this change**, because a revert would otherwise pause the supervisor on the marker. It is a gate entry with outcome `done`, the existing action `approve`, no owner proof, and a new optional `prompt` field. Old `reconcile` accepts it once in its own thread, and old `buddy-verify` refuses it for the missing proof. New code knows it by the `prompt` field: `reconcile` accepts it, `buddy-verify` refuses it, and `auto_cap`, `buddy approvals` and the digest's approvals don't count it.

**Fallback.** If a PR is still open at the same head an hour after its prompt entry with no current record, the list returns it, and the merge alert goes out. The list takes these from its own prompt entries, not from the search. It says Mybuddy tried to prompt the lead and no gate record appeared. This also holds if prompting has been switched off since.

### H. The sweep

- The new step runs after the position checks of all threads, and needs no change in a thread. It covers `--list`, the thread lookup, the alerts, and prompts if they are on.
- **Mybuddy's own project** stays excluded from everything except these merge alerts and closing them. The sweep and inbound threads stay excluded entirely.
- Alert closing also covers these alerts on threads and projects that the sweep otherwise skips.
- One unreadable PR is skipped, and named in the digest if it is still unreadable then. If the search itself fails, the sweep goes on without this step, and `supports` expires after 30 minutes.

### I. The digest

For v14 repos the digest adds what happened since the previous digest:
- PRs merged with a `policy` authorisation, by repo and number
- **gate refusals the sweeps saw**, counted by reason code, once per PR, head and code. `orch-gate` keeps only its latest record, so a refusal replaced between two sweeps isn't counted. The digest calls them "seen"
- merged PRs whose body has a `Reverts: #<n>` line for a PR that merged with a `policy` authorisation
- repos where a current record says `stopped`, and merged PRs with a `policy` authorisation whose verify on the main branch failed, was interrupted, can't be read, or is still missing an hour after the merge

`orch-gate` alone decides what is stopped, so the digest doesn't repeat its calculation. Sections with nothing in them are left out, a repo that couldn't be read is named, and the whole message stays within Telegram's limit.

## Constraints

- **Expected tripwire: permissions.** This changes the owner's approval path and alert rules, so it is `high` risk and the owner decides each merge.
- **Order:** the stricter proof (E) and merge alerts that aren't displaced (D) come first, and improve today's alerts. Reading records and `--list` may ship next, used by nothing yet. The alert command, the sweep step and `supports` then go live together. G and I follow, each as its own PR.
- **Merging is deploying.** The live tasks run from the main checkout, so once `main` is pulled there, the next sweep uses the new code and prompt. Nothing is restarted, and no test message goes to the owner without asking.
- State and audit files stay readable both ways: new code loads today's files, and today's code loads and keeps working with files that the new code wrote. After a revert, `supports` fails, so `orch-ledger` sends its own messages again. A yes to an open alert made here is refused (E). `buddy alert close` still closes it as `merged` or `closed`, but the old sweep doesn't try that in Mybuddy's own project or in `ignore_projects`. Those alerts stay open until someone closes them by hand.
- Everything Mybuddy decides from GitHub is fail-closed: what it can't read is never an approval.
- No new dependency. Bun stays. Verify with `bun run ci`.
- The repository is public: no private project names, hosts, account ids or thread contents in fixtures, docs or PRs.

## Acceptance criteria

- [ ] **AC1** — A fixture record in the exact format `orch-gate` writes, saying `human` or `stopped` for the current head, puts the PR in `--list` and produces one alert with door, risk, reasons and link, for `policy`, `small` and `off` repos. `allowed` and `not-ready` produce none unless `--asked`. Null ratings show as `not rated`.
- [ ] **AC2** — A record is ignored if it is by another account, for another head, repo or PR, malformed or duplicated. A look-alike by another account beside a valid record changes nothing. A PR opened by another account, with a record by ours and no linked thread, is in `--list`. So is a PR that targets another branch, or whose repo has no `.ph-orch.json`. A record on a later page is found. A failed page makes the PR unreadable, and nothing is claimed.
- [ ] **AC3** — A `y` reply relays an approval that `buddy-verify` confirms for that thread with `merge: {repo, pr, sha}`, and whose text passes `orch-gate`'s own pattern for that head only. A head that shares the first 7 characters fails it.
- [ ] **AC4** — A denial, a free-text reply, a go-ahead and an answer that all contain the approval wording, from a PR title or typed by the owner, don't pass that pattern in `buddy-verify`'s output. A merge approval written before this change doesn't pass either.
- [ ] **AC5** — A `y` to one of these alerts makes no merge call, also after `.ph-orch.json` disappears, the PR is retargeted or the head moves. Each of those is refused with its reason.
- [ ] **AC6** — A second sweep, two overlapping sweeps, another thread, and an open, snoozed, approved or declined alert all produce no second alert for the same head. A new head does, and so does a PR reopened at the same head whose alert closed without an answer from the owner. A sweep with an outdated head can't supersede a newer alert.
- [ ] **AC7** — Two PRs on one thread, and a question alert after a merge alert, all stay open and answerable. After a failed Telegram send, the next sweep alerts, and the failed one's code is refused. A failed `--asked` alert in a thread that doesn't change again is retried.
- [ ] **AC8** — `buddy alert close --reason handled` refuses an alert made by `buddy alert merge`. `merged`, `closed` and `superseded` close it, also in an ignored project and in Mybuddy's own.
- [ ] **AC9** — `--no-thread` sends one notice that no reply can approve, and it holds the claim. With a thread, a PR with another base or without `.ph-orch.json` is refused, and nothing is claimed.
- [ ] **AC10** — `buddy supports merge-records` exits 0 without secrets after a recent list. It exits 2 when paused, when the last completed list is older than 30 minutes or missing, and for an unknown feature.
- [ ] **AC11** — With `prompt_leads` missing or `false`, nothing is prompted. With `true`, a stalled PR is prompted once per head, in dry run too. Each condition in G has a test that fails without it.
- [ ] **AC12** — New and old `reconcile` both accept a prompt marker once in its own thread and refuse it in another. New and old `buddy-verify` both refuse it. Counters and the approvals report don't change.
- [ ] **AC13** — An hour after a prompt entry with no current record, one alert goes out, also when prompting is off by then and the account never commented on the PR, and a record that appears later for that head adds none.
- [ ] **AC14** — State and audit files written by the new code work in the code from before the change: they load, other open alerts can be answered, `buddy alert close` closes alerts made here as `merged` or `closed` in a thread that exists, and the supervisor doesn't pause. A `y` to one made here is refused without a merge call, also when `.ph-orch.json` is gone and dry run is on.
- [ ] **AC15** — The digest shows each line in I from fixtures, omits empty ones, counts a refusal once per PR, head and code, names a repo it couldn't read, and fits the limit at full width.
- [ ] **AC16** — `prompts/sweep.md` carries B and H, and tests pin its commands, the thread rule and the exceptions.
- [ ] **AC17** — No code path posts, edits or deletes a PR comment. A test's fake `gh` refuses any write.
- [ ] **AC18** — `bun run ci` passes on `main` after each merge.

## Open questions

None.

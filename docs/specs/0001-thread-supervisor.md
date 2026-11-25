# 0001 — Mybuddy: T3 Code thread supervisor

- **Status:** approved (Shaun, 2026-11-22)
- **Ledger:** 0001 · **Plan:** ../plans/0001-thread-supervisor.md
- **Author:** lead · **Date:** 2026-11-22

## Intent

Shaun runs many T3 Code threads across projects. They stall waiting on him: an
agent asks a question, proposes work and waits for a go-ahead, or has a PR
ready to merge. He wants those jobs to keep moving without being in the loop
constantly.

Mybuddy is a supervisor that sweeps open threads, unblocks what a written
policy allows, and reaches him on Telegram only when something needs him. He
can answer from his phone and the answer is relayed to the thread.

## Goals

- Sweep all open T3 threads across projects on a schedule.
- Under a policy file, on its own: answer agent questions, approve proposed
  work, merge PRs.
- Alert on Telegram when a thread needs Shaun, with enough context to decide
  without opening T3.
- Accept Telegram replies (approve, deny, merge, snooze, free text) and act on
  them.
- Record every decision it makes, and why, in an audit log.

## Non-goals (v1)

- Doing the threads' work itself, or starting new work.
- Approving another thread's permission prompts. T3 does not allow this; those
  are alerted on only.
- Telegram inline buttons. Replies are plain text (see Inbound).
- Multiple users or multiple machines.
- A web dashboard.

## Anti-goals

- A merge or approval that the policy did not allow, because text inside a
  thread persuaded the supervisor. Limits must hold even if the agent is
  fooled.
- Alert noise. Repeating an alert for the same unchanged situation is a
  failure.
- Silent action. Anything it does on its own must be in the audit log.

## Constraints (found in the environment)

- T3 scheduled tasks support interval and webhook triggers. Webhook tasks
  support filters on headers and body paths (`equals`, `in`, `exists`), all of
  which must match. A webhook URL is only issued when T3 Connect and run
  permission are available; this is unverified until the task is created.
- T3 tools available to a run: list threads across projects (by status,
  settled, snoozed), read a thread, send a message to a thread, list and
  answer a thread's pending questions, list a thread's PRs.
- Pending *questions* can be answered; *permission requests* cannot, and are
  not listed.
- A Telegram bot already exists. Its credentials are in Infisical, project
  `personal`, folder `/claude-telegram` (local map:
  `~/.claude/channels/telegram/.env`). The Claude Telegram plugin is disabled
  and must stay disabled: a bot has one listener.
- `gh` is authenticated with `repo` and `workflow` scopes; merges happen as
  Shaun's GitHub account. `bun`, `node`, `jq`, `inf` are installed.
- Secrets are never printed or committed; they are read through `inf run`.

## Approaches

- **A. All inside T3 (chosen by Shaun).** One interval task sweeps; one
  webhook task receives Telegram replies. A gate script enforces policy in
  code. Costs: each reply starts an agent run (tens of seconds), and it
  depends on T3 Connect giving Telegram a reachable URL.
- **B. Always-on bot service on make-1.** Long-polls Telegram, instant
  acknowledgements, buttons handled without an agent. Costs: a second service
  to keep alive, more code. Fallback if A's lag or reachability is a problem.
- **C. Re-enable the Telegram plugin, one long-lived Claude session.** Ruled
  out: unbounded context, dies on restart, no code-level gate.

## Design

### Parts

1. **Policy file** — `policy.yaml` in this repo. Global defaults plus
   per-project overrides.
2. **`buddy` CLI** — TypeScript on Bun, in this repo. The only way the
   supervisor sends Telegram messages, merges, or writes state. Subcommands:
   - `buddy notify` — send a Telegram message; returns the message id.
   - `buddy gate merge <pr-url>` — checks the policy, then merges or refuses
     with a reason.
   - `buddy gate approve <thread-id>` and `buddy gate answer <thread-id>` —
     check the capability setting, counter, pause and dry-run, record the
     action, or refuse.
   - `buddy state …` — read and write supervisor state.
   - `buddy log` — append to the audit log.
3. **Sweep task** — T3 scheduled task, every 10 minutes, fresh session each
   run, all runs in one thread. Its prompt is a pointer to
   `prompts/sweep.md`.
4. **Inbound task** — T3 scheduled task, webhook trigger, fresh session each
   run. Its prompt is a pointer to `prompts/inbound.md`.

### Policy

Three capabilities, each `off`, `ask` or `auto`:

- `answer_questions` — answer a thread's pending question.
- `approve_work` — tell a thread to go ahead with work it proposed.
- `merge` — merge a thread's PR.

`ask` means: send a Telegram alert with a recommendation and wait for a reply.

Default policy (my call, Shaun to adjust):

| Capability | Default | Auto allowed only when |
|---|---|---|
| `answer_questions` | `auto` | The answer follows from the thread's own spec or plan, or the agent named a recommended option and the choice is reversible. Otherwise `ask`. |
| `approve_work` | `auto` | The work is inside the scope the thread was originally given, adds no new external service, cost or dependency on production, and the thread has had fewer than 3 auto-approvals since Shaun last spoke in it. Otherwise `ask`. |
| `merge` | `auto` | All checks green, not a draft, base is the default branch, no unresolved review threads, diff at most 100 changed lines, no changed file matches the denylist. Otherwise `ask`. Applies to every project unless it overrides this. (Shaun's decision, 2026-11-22.) |

Global denylist of paths that always force `ask`: `.github/workflows/**`,
`**/migrations/**`, `**/.env*`, `**/*secret*`, infra and deploy config.

A project can be flagged `merge_deploys_prod: true` (merging to its default
branch ships to production). Such a project is never auto-merged; its
merges always go to Shaun, and a `y` merges them. (My call.)

A repo with no CI checks at all is never auto-merged; it is treated as `ask`.
(My call.)

Merge mechanics: squash, per-project override of the method. The supervisor
never deletes a branch; head-branch cleanup is left to GitHub's "Automatically
delete head branches" repository setting, which is safe when a branch has
moved. (Lead's call after the review of PR #2, 2026-11-22.)

The gate itself only ever merges a PR. It has no code path for force pushes,
branch deletions, deploys or secrets, so
those are impossible for the supervisor rather than forbidden by a list. Free
text Shaun relays to a thread is his own instruction and is passed on
unfiltered. (My call; replaces the earlier "never-list".)

**What a Telegram `y` overrides.** It overrides `merge: ask`, the 100-line
limit, the path denylist and unresolved review threads. It does not override:
failing or pending checks, draft status, a non-default base branch, the pause
flag, or the PR head having changed since the alert was sent. In those cases
the gate refuses and the supervisor says why. (My call.)

Other policy settings: `dry_run` (default `true` at first, see Rollout),
`paused`, quiet hours (alerts held and sent as one message when they end,
except failures marked urgent), projects to ignore.

### Where the limits are enforced

Thread content is untrusted input to the supervisor: it can contain text from
web pages, other agents, or tool output. So:

- The merge conditions that can be checked mechanically (checks, draft, base,
  size, paths, pause, dry-run, repo allowlist) are checked by
  `buddy gate merge` from GitHub's own data, not from what the thread says.
  The agent cannot merge any other way; the prompts forbid `gh pr merge`
  directly, and the gate is the only code that calls it.
- **Proof that Shaun approved.** `buddy notify` generates a random code for
  each alert, appends it to the Telegram message itself, stores only its hash
  with the alert (and the PR head SHA), and does not print it. The sweep agent
  never sees it. When Shaun replies to the alert, Telegram's update includes
  the original message text, so the inbound run can pass the code to the gate.
  A human-approved merge requires a code that matches the alert's hash; a
  fooled sweep agent has no way to produce one. A reply that is not a
  reply-to (alert id typed by hand) can relay text but cannot authorise a
  merge. (My call.)
- **Reversible actions are held by prompt plus reconciliation, not a hard
  gate.** Answering a question and sending a go-ahead happen through T3 tools
  in the agent run. The prompts require calling `buddy gate answer` or
  `buddy gate approve` first, which check pause, dry-run, the capability
  setting and the counter, and write the audit entry. Each sweep then compares
  the `[mybuddy]` messages found in threads against the audit log; a message
  with no matching entry pauses the supervisor and alerts Shaun as urgent.
  (My call: hard gate for what cannot be undone, detection for what can.)
- Judgment conditions (is this in scope, is this reversible) are the agent's.
- **Loop cap.** The gate keeps one counter per thread covering auto-answers
  and auto-approvals together. At 3 it refuses and the thread escalates to
  Shaun. It resets only on a Telegram reply to an alert whose code verifies.
  A message Shaun types directly in the thread does not reset it; the thread
  escalates and he answers the alert. (Lead's call after review, 2026-11-22:
  an agent-reported "the human spoke" could be forged.)
- **Loosening needs proof.** `/pause` and `/dryrun on` always work. `/resume`
  and `/dryrun off` work only as a reply to a supervisor message whose code
  verifies; otherwise the supervisor sends a status message to reply to. No
  CLI command available to the sweep can resume, leave dry-run or reset the
  cap. (Lead's call after review, 2026-11-22.)
- Telegram replies are trusted only from Shaun's user id and only as one of
  the listed actions or as text to relay.

### Sweep

Each run:

1. Stop if `paused`.
2. List threads across all projects that are not settled and not snoozed, in
   statuses waiting, idle, completed, failed, interrupted. Skip mybuddy's own
   threads and ignored projects.
3. For each, compare with stored state (last seen position). Skip unchanged
   threads.
4. Read the new part of the thread and classify:
   - **Pending question** → answer under policy, or alert.
   - **Proposed work awaiting go-ahead** → approve under policy via the gate
     and a message to the thread, or alert.
   - **PR open and work finished** → `buddy gate merge` if `auto`, else alert
     with a recommendation.
   - **Waiting with no pending question** (likely a permission prompt),
     **failed**, or **interrupted** → alert.
   - **Finished, nothing owed** → no alert; listed in `/status`.
   - **Still working or nothing new** → nothing.
5. Write state and audit entries.

After a merge, the supervisor posts a `[mybuddy]` note in the thread saying
the PR was merged. It does not mark the thread settled; the thread simply
stops being acted on until something new appears in it. (My call.)

Every message the supervisor sends into a thread starts with a fixed marker
(`[mybuddy]`) so it is distinguishable from Shaun.

### Alerts

One Telegram message per situation, not per sweep. Each has a short id, the
project and thread title, what is being asked, the supervisor's
recommendation, and how to reply. Example:

```
#a41 · crf-cms · "Add export flow"
Wants to merge PR #212 (+180/−22, checks green).
Recommend: merge.
Reply: y / n / or text to send to the thread
```

An alert is not repeated while the situation is unchanged. One reminder after
4 hours unanswered; then silence until it changes.

### Inbound

Telegram's webhook points at the inbound task's URL, limited to `message`
updates. The secret token in the T3 webhook URL authenticates the request.
Filters: `body.message.from.id` equals Shaun's Telegram user id,
`body.message.chat.id` equals his private chat id, and `body.message.text`
exists. A filter on the secret-token header is optional hardening; it is off at
go-live (2026-11-24) because setting it stores the secret in the task
definition and in the session that creates the task. Text replies only, so
one filter set covers every update; this is why v1 has no buttons.

Reply handling:

- A reply to an alert message (Telegram's reply-to), or text starting with
  the alert id: `y`/`approve`/`merge` → do the recommended action through the
  gate; `n`/`deny` → tell the thread no and record it; `snooze 2h` → hold;
  anything else → relay the text to the thread as Shaun's instruction.
- Commands with no alert: `/status` (what is open, waiting, done), `/pause`,
  `/resume`, `/dryrun on|off`.
- Unrecognised or ambiguous text → ask on Telegram which alert it is for; do
  nothing else.

Every inbound message gets a short confirmation of what was done.

#### One-tap buttons (decided 2026-11-24)

Shaun first chose tapped 👍 / 👎 reactions, then replaced that with buttons the same day. A reaction update carries no message text, so it cannot carry the alert's code, and every approval gate verifies that code against the alert's stored hash (`src/commands/gate.ts`, `src/gate/action.ts`). Accepting reactions would have meant gates that approve without the code. Reactions are not supported.

- Each single alert is sent with an inline keyboard: **Approve** when a proven `y` would do something for that alert (a merge, approve or answer action, or a thread attention alert with a recommendation), and **Decline** always. Quiet-hours batches, reminders, digests and status messages carry no buttons.
- A tap arrives as a `callback_query` update whose `message` is the full alert message, code included. `buddy inbound` treats it exactly as a reply to that message with the text `y` or `n`: same proof, same gates, same markers, same audit shape. The callback data holds only the verb, never the code or an id.
- `buddy inbound` answers the callback query so the button stops spinning, and removes the keyboard from an alert once it is resolved. A tap on a resolved, held or unknown alert answers "Already handled" and does nothing else.
- Going live needs `callback_query` in the webhook's allowed updates and a change to the webhook task's filters (they require `body.message.*` today). The lead does both after merge, with Shaun's OK, because dropping the filters lets a stranger's message start an inbound run that the CLI then rejects.

#### Alerts handled outside Telegram (decided 2026-11-25)

Shaun asked that a Telegram alert be updated when he deals with it directly in T3. On 2026-11-25 there were 20 open alerts, most already dealt with in their threads.

- The sweep closes an open alert when what it asked for is no longer current: the PR was merged or closed, the PR head moved (a new alert replaces it), the pending question was answered, or the owner has written in the thread since the alert was sent.
- Closing is a `buddy` command that can only resolve alerts. It never approves, merges, answers or posts to a thread, and it mints no marker. For a merge alert it checks GitHub itself before accepting "merged" or "closed".
- The Telegram message is edited in place: the original text stays, with a final line such as "✅ Handled in T3" or "✅ Merged" and the time, and the buttons are removed. No new message is sent, so closing alerts makes no noise. A failed edit is noted and does not stop the sweep.
- A closed alert gets no reminder and is refused if tapped or replied to, as any resolved alert is today.

### State and audit

Outside the repo, under `~/.local/state/mybuddy/`:

- `state.json` — per-thread last seen position, open alerts (id, thread,
  proposed action, Telegram message id, sent time), auto-approval counters,
  pause and dry-run flags.
- `audit.jsonl` — one line per decision: time, thread, what it saw, what it
  did or would have done, which policy rule, outcome.

Sweep and inbound runs can overlap, so `buddy state` writes take a file lock.

### Rollout

1. `dry_run: true`: it takes no action on its own. What it would have done
   goes to the audit log and into a digest sent twice a day, not one message
   each. `ask` alerts are sent as normal, and Shaun's replies act for real
   (a `y` merges). Shaun checks its judgment for a few days. (My call.)
2. Turn on `answer_questions` and `approve_work`.
3. Turn on `merge` (auto for green changes up to 100 lines, everywhere).

## Left to the builder

- `policy.yaml` schema details and validation.
- CLI structure, tests (the gate and reply parsing are the parts that must be
  tested), locking mechanism.
- Exact prompt wording.
- Which permission mode the two scheduled tasks need to run unattended, and
  the narrowest allowlist that works.
- Setup script: read secrets through `inf run`, create the two tasks, register
  the Telegram webhook, send a test message.
- Verifying on creation that T3 Connect returns a webhook URL Telegram can
  reach. If not, stop and report: the fallback is approach B.

## Open risks

- T3 Connect reachability from Telegram (above).
- The inbound filter value (secret and user id) is stored in the T3 task
  definition in plain text.
- Sweep cost: a run every 10 minutes uses tokens even when nothing changed.
  The unchanged-thread check keeps runs short; the interval is a policy
  setting.

## Acceptance criteria

- [ ] AC1 — `policy.yaml` loads and validates; per-project overrides resolve
  over the defaults in this spec; an invalid file fails with a named field.
- [ ] AC2 — State writes are locked read-modify-write; two concurrent writers
  lose no update. Every decision appends one line to `audit.jsonl`.
- [ ] AC3 — `buddy notify` sends one Telegram message per situation, appends a
  random code to the message, stores only its hash, never prints the code,
  does not resend for an unchanged situation, and reminds once after 4 hours.
- [ ] AC4 — `buddy gate merge` merges only when every condition in "Policy"
  holds, judged from GitHub's data. With a valid alert code it applies the
  "What a Telegram `y` overrides" rules and refuses if the head SHA changed.
  It is the only code that runs `gh pr merge`.
- [ ] AC5 — `buddy gate approve` and `buddy gate answer` enforce the capability
  setting, pause, dry-run and the shared cap of 3, and reset the cap only
  when Shaun speaks.
- [ ] AC6 — Inbound handling turns a Telegram update into exactly one action
  per "Inbound", merges only for a reply-to with a matching code, and asks
  which alert when the text is ambiguous.
- [ ] AC7 — `buddy reconcile` pauses the supervisor and sends an urgent alert
  when a `[mybuddy]` message has no audit entry.
- [ ] AC8 — `prompts/sweep.md` and `prompts/inbound.md` implement "Sweep" and
  "Inbound" using only `buddy` and the T3 tools; `scripts/setup.ts` registers
  the Telegram webhook and sends a test message; `README.md` is the runbook.
- [ ] AC9 — `bun test && bunx tsc --noEmit` passes; no secret value appears
  in the repo, in command output, or in the audit log.

## Open questions

None.

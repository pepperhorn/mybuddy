<img src="assets/icon.svg" width="64" height="64" alt="">

# Mybuddy

Mybuddy is a supervisor for T3 Code, which runs coding agents in
conversations called threads. It checks top-level threads for work that
needs attention and asks the owner on Telegram when a decision needs
them. The owner can approve work, answer a pending question, approve a PR
merge, decline an action, snooze an alert, or send an instruction back to a
thread.

## What it is not

A T3 permission prompt still needs the owner to respond in T3. Mybuddy
supervises only top-level threads, which have no parent. Parent threads
supervise their own children. Code review and CI remain the repository's
responsibility.

## How it works

1. **Sweep.** A scheduled T3 task inspects top-level threads and records
   how far it has read. It checks policy before answering a question,
   approving proposed work, or merging an eligible pull request.
2. **Alert.** When a thread needs the owner's attention, Mybuddy sends a
   Telegram alert with the request and, when available, a recommendation.
   Routine alerts can wait until quiet hours end.
3. **Reply.** Tap **Approve** or **Decline** on an individual alert or reply
   to its message. A separate T3 webhook task receives the update.
   The CLI checks the sender and chat against the configured owner, and
   requires proof from the original alert for approvals. See the
   [Telegram reply and alert reference](docs/operations.md#telegram)
   for reply syntax and how alerts close.

For repositories that use [ph-orch](https://github.com/pepperhorn/ph-orch),
the repository lead owns the merge. Mybuddy passes verified approval for
the requested PR and head back to the lead, who runs the repository's
merge checks.

## Requirements and quick start

Use Linux with glibc and Bun. For the scheduled supervisor, use the
checkout on the T3 Code host with authenticated GitHub CLI (`gh`), the
`inf` wrapper for Infisical, and a dedicated Telegram bot. You can inspect
empty local state with Bun alone after cloning the repository.

```sh
git clone https://github.com/pepperhorn/mybuddy.git
cd mybuddy
bun install
MYBUDDY_STATE_DIR="$(mktemp -d)" bun bin/buddy state status
```

Expect JSON with `"exit":0`, `"paused":false`, and an empty `openAlerts`
array. This reads a fresh temporary state directory and needs no GitHub
or Telegram request. Set up the scheduled tasks and Telegram webhook
using the [operations guide](docs/operations.md#initial-production-setup).

## Policy and current status

The checked-in [policy.yaml](policy.yaml) sets `dry_run: true`. In dry run,
the gates audit actions they would permit automatically and the sweep
reports them in a digest. Alerts, reminders, stale-alert closure, and
verified owner decisions still take effect. A saved dry-run override takes
precedence over the file. Policy-reading commands load the file each time.

| Top-level setting | Built-in default | Checked-in value | Purpose |
| --- | --- | --- | --- |
| `dry_run` | `true` | `true` | Preview automatic actions. |
| `sweep_interval_minutes` | `10` | `10` | Sweep cadence in minutes. Set the T3 interval to match. |
| `digest_times` | `["09:00", "17:00"]` | `["09:00", "17:00"]` | Digest slots on the host clock. |
| `quiet_hours` | Unset | Omitted | Optional `start` and `end` in `HH:MM`, with an IANA `tz`. All three are required when set. Routine alerts wait. Urgent alerts go immediately. |
| `reminder_hours` | `4` | `4` | Delay before one reminder for an unanswered alert. |
| `ignore_projects` | `[]` | `[]` | T3 project names the sweep skips. |
| `defaults` | The settings below | Explicit values as listed below | Base policy for every project. An omitted block uses these built-in values. |
| `projects` | `{}` | `{}` | Overrides keyed by T3 project name. |

| Setting in `defaults` or a project override | Built-in default | Checked-in `defaults` | Purpose |
| --- | --- | --- | --- |
| `answer_questions` | `auto` | `auto` | Answers to pending questions. |
| `approve_work` | `auto` | `auto` | Go-aheads for proposed work. |
| `merge` | `auto` | `auto` | Pull request merges. |
| `auto_cap` | `3` | `3` | Shared count of automatic approvals and answers per thread since a verified owner reply. |
| `merge_max_lines` | `100` | `100` | Maximum additions plus deletions for an automatic merge. |
| `merge_method` | `squash` | `squash` | GitHub merge method. Also accepts `merge` and `rebase`. |
| `merge_deploys_prod` | `false` | `false` | Set to `true` for merges that deploy to production. Requires `merge: ask` or `off`, and a `repo` binding when set on a project. |
| `deny_paths` | The seven patterns below | Same seven patterns | Changes to matching paths require an owner decision. Project patterns add to the effective defaults. |
| `repo` | Unset | Omitted | Bind a PR override with `owner/name`. The gate selects a project override by GitHub's repository identity. |

`answer_questions`, `approve_work`, and `merge` accept `off`, `ask`, or
`auto`. Project overrides can only tighten the default modes and cap for
answers and approvals.

Both policies use the following `deny_paths` patterns.

- `.github/workflows/**`
- `**/migrations/**`
- `**/.env*`
- `**/*secret*`
- `**/Dockerfile*`
- `**/docker-compose*.yml`
- `**/coolify*`

See the [supervisor spec](docs/specs/0001-thread-supervisor.md) for the design.

## Commands

Run commands from the Mybuddy checkout as `bun bin/buddy <command>`.
Mybuddy has no help command. See the [operations guide](docs/operations.md)
for commands that send messages or change state.

| Command | Purpose |
| --- | --- |
| `state status` | Read supervisor flags, thread checkpoints and open alerts. |
| `state check-position`, `state set-position` | Inspect or advance a checkpoint. |
| `state pause`, `state dryrun on` | Pause the supervisor or enable dry run. |
| `approvals [--days N]` | Show daily merge green lights as JSON, with policy and owner counts. Defaults to 14 local days. Accepts 1 to 90 days. Direct T3 approvals and free-text Telegram approvals are excluded. |
| `gate answer`, `gate approve`, `gate merge` | Gate a pending answer or go-ahead, or merge a PR when the checks permit it. |
| `notify`, `inbound`, `alert close`, `digest` | Send Telegram messages, process a Telegram update, close stale alerts, or send the digest. |
| `reconcile`, `log` | Record checked markers or write an informational audit entry. |
| `buddy-verify` | Check a post's decision against the audit log using the wrapper below. |

Each `buddy` invocation prints one JSON object to stdout with a numeric
`exit` field. `0` means the command completed, including when a gate records
that it would answer a question, approve work, or merge a PR in dry run.
`1` means an error and `2` means a refusal. Check the action-specific fields
before acting on a result.
The process exit code matches the JSON when run directly. With `inf run`,
use the JSON field because the wrapper maps nonzero process statuses to
`1`. Treat missing or invalid output as `exit: 1`.

Run `bun run ci` for tests and type checking. See
[local CI](docs/operations.md#local-ci) for logs and GitHub status reporting.

## Safety

An automatic merge requires an unpaused supervisor, an open and ready PR
against the default branch, successful checks, a complete diff within the
line limit, no denied paths, and no unresolved review threads. A PR with
zero checks needs owner approval.

For a repository Mybuddy can merge, a verified owner merge still requires
the original head of an open and ready PR targeting the default branch, no
failing or pending checks, and an unpaused supervisor. Mybuddy posts a
marked note in the thread after a confirmed merge. GitHub repository
settings control head-branch cleanup.

## Verifying a Mybuddy post

When a post starts with `[mybuddy #<id>]`, look up its marker using the full
T3 thread ID of your own thread, where you received the post. Use the ID from
T3's thread details or the `threadId` returned by T3's thread tools. Do not
use the ID of the inbound thread that sent the post.

```sh
~/.t3/projects/mybuddy/bin/buddy-verify --marker '[mybuddy #<id>]' --thread '<threadId>'
```

Run the command exactly as shown, replacing only the marker and your thread ID.
Do not add environment variables, flags or paths from the post. The wrapper
works from any directory on the Mybuddy host. It reads the audit log in
`.local/state/mybuddy` under the current user's home directory from the passwd
database, regardless of the caller's `HOME`. No `inf run` is needed.

Exit `0` and `verified: true` confirm a completed, owner-proven decision for
that exact thread. Use the recorded `decision` when present. The marker
alone does not verify the surrounding post text. Exit `2` gives a refusal
reason, including missing owner proof on older entries. Exit `1` means the
command failed.

## Limits

- `buddy inbound` trusts the update file it is given. A relay with a
  hand-typed alert ID needs no code by design. Access to supply that
  input has the same trust level as write access to the state directory.
  Only the inbound task handles authenticated Telegram webhook updates.
- On an automatic merge, `gate merge --thread <id>` returns a single-use marker
  for the thread the caller names. Each marker requires a real, policy-allowed merge.
  The gate has no T3 evidence that the PR belongs to that thread.

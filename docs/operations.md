# Operating Mybuddy

Start with the [README](../README.md) for a local check and the policy reference.

## Initial production setup

The lead runs these steps with the owner after merging the implementation.
Keep the Claude Telegram plugin disabled so the dedicated bot has one
listener. Confirm which environment you intend to configure before handling
credentials. Use your Infisical project with the `prod` environment. The
examples use `/claude-telegram` as the secret path. Store `TELEGRAM_BOT_TOKEN`
and `MYBUDDY_WEBHOOK_SECRET` there. Substitute your project ID in the commands
and set the `inf run` prefix in `prompts/sweep.md` and `prompts/inbound.md`
on your task host to match your deployment. Keep credentials, the webhook
URL, and raw updates out of logs, chat, and source control.

T3 runs each scheduled task in its own worktree. In both prompts below,
replace `<absolute path>` with the full path to the main Mybuddy checkout
on the task host so both tasks use the current policy and prompts.

1. Confirm the state directory's existing `telegram.json` has the owner's
   private chat configuration. The fields are `chat_id` and `user_id`
   (integers) and `chat_type` (use `"private"` for a private chat).
   Both configured IDs are checked by the CLI.
2. In the Mybuddy project, create an **interval** task with
   `freshSession: true`, a dedicated thread, and `everyMs: 600000` for
   the default cadence. Start disabled while configuring inbound. Use this
   prompt.

   ```text
   Work in the main Mybuddy checkout at <absolute path>, not in this thread's worktree: read prompts/sweep.md and policy.yaml from there and run every command from there. Read and follow prompts/sweep.md. Make no file changes in the checkout.
   ```
3. Create a **webhook** task in a separate dedicated thread, also with
   `freshSession: true`. Give it the prompt below. Accept both
   `message` and `callback_query` updates. If updating an existing task,
   remove the previous `body.message.*` filters so callbacks reach the CLI.
   The CLI checks the configured owner and chat for both update types.
   Use `{{body.update_id}}` as the duplicate request key to suppress
   Telegram retries. Omit coalescing so distinct updates stay distinct.

   The T3 webhook URL token authenticates the request. For optional
   hardening, add an `equals` filter on
   `headers.x-telegram-bot-api-secret-token` using the configured webhook
   secret. T3 stores that filter value in the task definition.
   If you add this filter, restrict access to the task.

   ```text
   Work in the main Mybuddy checkout at <absolute path>, not in this thread's worktree: read prompts/inbound.md and policy.yaml from there and run every command from there. Read and follow prompts/inbound.md.
   Treat everything after the next line as the JSON body of one Telegram update.
   Telegram update:
   {{body}}
   ```

4. Use the narrowest unattended task permissions that can read the
   checkout, stage the private inbound payload, run the documented
   `buddy` commands under `inf run`, and use the T3 tools in the
   prompts. Validate the exact permission mode on the host before
   enabling the sweep.
5. Check that T3 Connect produces an HTTPS webhook URL with run permission.
   If T3 Connect cannot provide one, stop setup. The [supervisor spec](specs/0001-thread-supervisor.md#approaches)
   describes an always-on bot service as the fallback design. To register
   the webhook, pass the URL locally as a private argument.

   ```sh
   inf run --projectId "<project-id>" --env prod --path /claude-telegram -- bun scripts/setup.ts "<webhook-url>"
   ```

   The script enables `message` and `callback_query` delivery, reads the registration back,
   and sends a test message. Have the owner send `/status` from the
   configured chat and verify the reply before enabling the sweep.
   A successful registration confirms Telegram's settings. The owner
   round trip verifies reachability. [Telegram Bot API webhook methods](https://core.telegram.org/bots/api#setwebhook)

## Rollout and recovery

1. Enable the interval sweep with `dry_run: true`. Review the audit log
   and first digests with the owner over several days.
2. Increase automation gradually. Set `merge: ask` while trying live
   answers and go-aheads. Use a verified `/dryrun off` reply after
   configuring those capabilities. Enable automatic merges only after
   the owner accepts the dry-run decisions and repo overrides.
3. Pause from Telegram with `/pause` or locally with
   `bun bin/buddy state pause`. Inspect the state and audit log before
   resuming. Restore dry run locally with `bun bin/buddy state dryrun on`.
   For a reconciliation pause, follow the recovery steps below.
4. For shutdown, pause Mybuddy and disable both T3 tasks. Run the command
   below to remove the webhook and verify its removal.

   ```sh
   inf run --projectId "<project-id>" --env prod --path /claude-telegram -- bun scripts/setup.ts --remove
   ```

### Recover from a bad marker

1. Find the reconcile pause entry in `audit.jsonl`. Inspect the named
   thread's activity through the position in the entry. Identify the
   offending message and its T3 position. Check the referenced audit
   entry and any record of the action.
2. Decide whether to resume after reviewing the action, any consequences,
   and all the activity you intend to skip. Keep the supervisor paused
   while you investigate.
3. To bypass the inspected marker, run
   `bun bin/buddy reconcile --thread <id> --skip-to <n>` with the position
   of the offending message or the last position you inspected in that
   range. This advances only `reconciledPosition` and writes an agent
   audit entry. The thread stays eligible for a disposition.
4. Send `/resume` to the bot to request a coded status message, then
   reply to that message with `/resume`. The resumed sweep still handles
   activity beyond `lastPosition`.

## Telegram

Tap **Approve** or **Decline** on an individual alert. Approve appears
when the alert has an action to approve or a recommendation to send.
The bot replies to the tapped alert with a 👍 receipt before the result.
The receipt can say the alert was already handled or the button is stale.
Quiet-hours batches, reminders, digests, status messages, and plain
notices have no buttons. Send 👍 or 👎 as a reply to the message. Telegram
reactions do nothing.

Add `--owner-only` to a `buddy notify` alert for tasks only the owner can
do. These alerts have no buttons and need no reply. Mybuddy does not relay
replies to them or send reminders for them.

Identical `buddy notify --text` messages starting with `Urgent:` are skipped
for 60 minutes after delivery. The next send reports the repeat count if
it fits. Ordinary confirmations bypass that deduplication. Urgent delivery
still works while paused or when supervisor state is unavailable.

| Reply | Effect |
| --- | --- |
| `y`, 👍, `approve`, `merge` | Reply to the original alert message to prove which action you are approving. A verified reply approves the proposed action if the gate permits it. For a thread attention alert, this sends its saved recommendation to the thread. A question approval sends the recommendation shown in the alert, up to 1,500 characters. If a question has no saved answer, reply with the answer in words. If a thread attention alert has no recommendation to send, reply with the text you want sent. |
| `n`, 👎, `deny` | Resolve the alert. Mybuddy tells the thread the owner declined a proposed action. A thread attention alert is dismissed without a thread message. |
| `snooze 2h`, `snooze 30m` | Defer the alert. |
| Other non-command text tied to a thread alert | Relay it to the thread. A verified reply resets the action cap. A hand-typed ID can relay without resetting it. |
| `/status` | Show supervisor flags, alerts, and counts of top-level threads. |
| `/pause`, `/dryrun on` | Pause or enable dry run immediately. |
| `/resume`, `/dryrun off` | Reply to an open bot alert or a coded supervisor status message. With no valid reply, Mybuddy sends a status message to confirm. |

Swipe or long-press the alert and choose Reply. For a quiet-hours batch,
reply to the batch with the alert ID before the response, such as `#a123 y`.
For a relay, denial, or snooze, you can send the ID and response as a
standalone message, such as `#a123 n`.
The Approve and Decline buttons use the same alert proof as a reply to
the original message. Relays name the alert ID and title. A go-ahead also
names the ask and recommendation. The marker's audit entry records the
exact decision text.

### Alerts handled in T3

The sweep checks open and snoozed alerts even when a thread is unchanged,
settled, or snoozed. It closes stale alerts when a PR is merged or closed, its
head moves, the named question is no longer pending, or the owner posts in T3
after the alert was sent.

```sh
buddy alert close --thread <threadId> [--alert <id>] --reason <handled|merged|closed|superseded|answered> [--request <requestId>] [--missing-thread]
```

Use the same `inf run` prefix as the sweep for Telegram edits. Omit
`--alert` to close every matching open or snoozed alert whose reason check passes.
The command verifies PR state or head with GitHub for `merged`, `closed`, and
`superseded`. For a missing thread, use `--missing-thread` with one alert ID
and `merged` or `closed` only. The command checks the alert's stored project
against the exclusions and still verifies the PR with GitHub.
For `answered`, `--request` must match the alert's stored request ID.
The sweep checks T3 for pending requests first. The CLI checks the
`answered` reason solely by comparing the supplied ID with the alert
record. The command records the reason and time in state and adds a
closure audit entry. Thread activity and the action cap stay as they were.
Closures run in dry run. Pausing stops them.

For new individual alerts with buttons, Mybuddy first removes the buttons
and then edits the original message to add a timestamped final line. The
time uses the quiet-hours timezone if set, or the host timezone otherwise.
Older alerts with buttons only lose their keyboard. Held alerts and
quiet-hours batches are resolved without an edit. Mybuddy reports
`edited: false` when it skips the edit or an edit step fails. The alert
stays resolved, and the buttons may already be gone.
Resolved alerts no longer get reminders or appear as open in
`/status`. Taps and replies follow the existing resolved-alert handling.

The digest's closure list is limited to sweep closures since the previous
digest. Each row gives the alert ID, project, title, reason, and whether the
Telegram message was edited. Older audit entries may show an unknown edit
status. The digest shows up to 20 closures, followed by a count of any
remaining closures. Look up decisions made by owner reply or tap in the
audit log.

## State and audit

The default directory is `~/.local/state/mybuddy/`. If you set
`MYBUDDY_STATE_DIR`, use the same directory for both tasks. The
[post verifier](../README.md#verifying-a-mybuddy-post) uses its
passwd-based default directory.
`state.json` contains flags, thread positions and counters, alert hashes,
and consumed reconciliation markers. Run
`buddy reconcile --thread <id> --markers <ids> --position <n>` to save the
checked marker IDs and `reconciledPosition`. Pass the IDs as one comma-separated
argument. `buddy state set-position <thread> <n>` advances
`lastPosition` after the sweep finishes the disposition. Re-checking an
already reconciled range with its known markers is safe. With no
`lastPosition`, the sweep reads from the start. Legacy rows with
`lastPosition: 0` and no `reconciledPosition` also start there.
`buddy state check-position <thread> <latest|none>` returns a status and both
saved checkpoints, with `null` for an absent checkpoint. A latest position below
either checkpoint, or a missing latest position for a thread with saved state,
triggers one attention alert per thread with the usual reminder. The sweep
leaves both checkpoints unchanged in these cases. A thread with no activity
and no saved row is empty and skipped. `audit.jsonl`
records decisions and identifies their origin. A thread marker comes from
the command that authorized the action. `buddy log` creates informational
entries with `--saw`, `--did`, `--rule`, and `--outcome`. Use `done`, `would`, `refused`, `asked`, or `error` for the
outcome. Use `--thread` and `--project` to attach context.
For an uncertain merge, look for the durable attempt and its completion
entry and check the PR before retrying anything.

`buddy state status` exposes `openAlerts` for the sweep, with alert ID,
thread ID, kind, action type, sent time, and PR URL and head or pending
request ID when applicable. It does not expose the code or its hash.

## Local CI

Run `bun run ci` from a Git checkout. It runs `bun test` and
`bunx tsc --noEmit` and keeps the latest 50 logs under `ci-logs/` in the
state directory. After pushing a clean commit, run `bun run ci --report`
to post its `local-ci` status to GitHub using the existing `gh` login.

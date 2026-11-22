# Plan 0001 — Mybuddy: T3 Code thread supervisor

- **Spec:** ../specs/0001-thread-supervisor.md
- **Base:** main @ 543fa53 (plus the docs commit that adds this plan)
- **Verification (whole item):** `bun test && bunx tsc --noEmit`

## Approach

A TypeScript CLI on Bun (`bin/buddy`) holds every rule that must not depend on
an agent's judgment. Two T3 scheduled tasks (created by the lead after T4
merges) run prompts from `prompts/` that use the CLI and the T3 tools.

The CLI is a thin dispatcher: `src/cli.ts` loads `src/commands/<name>.ts` by
the first argument, so each task adds command files without editing a shared
file.

## Global constraints

- Runtime: Bun, TypeScript strict. Dependencies: `yaml` and `zod` only. No
  other runtime dependency without asking in the return handoff.
- Every command prints one JSON object on stdout. Exit codes: `0` done or
  allowed, `2` refused by policy, `1` error.
- State directory: `$MYBUDDY_STATE_DIR`, default `~/.local/state/mybuddy`.
  Tests always set it to a temp directory.
- Secrets come from the environment only: `TELEGRAM_BOT_TOKEN`,
  `MYBUDDY_WEBHOOK_SECRET`. Never print, log or write them. The Telegram chat
  id and user id are read from `<state dir>/telegram.json`
  (`{chat_id, user_id, chat_type}`), which already exists on the machine.
- All network and process calls (`fetch`, `gh`) go through an injectable
  function so tests never touch the network or GitHub.
- Messages the supervisor posts in threads start with `[mybuddy #<auditId>]`.
- TDD: write the failing test first for every behaviour listed under a task.

## Shared interfaces (T1 produces, T2–T4 consume)

```ts
// src/core/types.ts
type Mode = 'off' | 'ask' | 'auto';
interface ProjectPolicy {
  answer_questions: Mode;      // default 'auto'
  approve_work: Mode;          // default 'auto'
  merge: Mode;                 // default 'auto'
  merge_max_lines: number;     // default 100 (additions + deletions)
  merge_method: 'squash' | 'merge' | 'rebase'; // default 'squash'
  merge_deploys_prod: boolean; // default false
  deny_paths: string[];        // default: '.github/workflows/**', '**/migrations/**', '**/.env*', '**/*secret*', '**/Dockerfile*', '**/docker-compose*.yml', '**/coolify*'
  auto_cap: number;            // default 3
  repo?: string;               // 'owner/name'
}
interface Policy {
  dry_run: boolean;            // default true
  sweep_interval_minutes: number; // default 10
  reminder_hours: number;      // default 4
  digest_times: string[];      // default ['09:00', '17:00']
  quiet_hours?: { start: string; end: string; tz: string };
  ignore_projects: string[];
  defaults: ProjectPolicy;
  projects: Record<string, Partial<ProjectPolicy>>;
}
type AlertAction =
  | { type: 'merge'; prUrl: string; headSha: string }
  | { type: 'approve' }
  | { type: 'answer'; requestId: string }
  | { type: 'none' };
interface Alert {
  id: string;                  // 'a' + 3 base36 chars, unique among open alerts
  threadId: string; project: string;
  kind: 'question' | 'approval' | 'merge' | 'attention';
  action: AlertAction;
  fingerprint: string;         // same situation => same fingerprint
  codeHash: string;            // sha256 hex of the code
  telegramMessageId?: number;
  sentAt: string; remindedAt?: string;
  status: 'open' | 'resolved' | 'snoozed'; snoozeUntil?: string;
}
interface ThreadState { lastPosition: number; autoCount: number; lastHumanAt?: string }
interface State {
  paused: boolean; dryRunOverride?: boolean;
  threads: Record<string, ThreadState>;
  alerts: Record<string, Alert>;
  heldAlerts: string[];        // alert ids held during quiet hours
}
interface AuditEntry {
  id: string; at: string; threadId?: string; project?: string;
  saw: string; did: string; rule: string;
  outcome: 'done' | 'would' | 'refused' | 'asked' | 'error';
}

// src/core/policy.ts
loadPolicy(path?: string): Policy            // default <repo>/policy.yaml; throws PolicyError naming the field
resolveProject(p: Policy, key: { project?: string; repo?: string }): ProjectPolicy
isDryRun(p: Policy, s: State): boolean       // s.dryRunOverride ?? p.dry_run
inQuietHours(p: Policy, now: Date): boolean

// src/core/state.ts
withState<T>(fn: (s: State) => T | Promise<T>): Promise<T>  // exclusive lock, read-modify-write, atomic rename
readState(): Promise<State>

// src/core/audit.ts
audit(e: Omit<AuditEntry, 'id' | 'at'>): Promise<AuditEntry>  // appends to audit.jsonl
readAudit(): Promise<AuditEntry[]>

// src/core/alerts.ts
createAlert(s: State, a: Omit<Alert, 'id' | 'codeHash' | 'sentAt' | 'status'>): { alert: Alert; code: string }
findOpenByFingerprint(s: State, fingerprint: string): Alert | undefined
verifyAlertCode(s: State, alertId: string, code: string): boolean  // constant-time compare of hashes

// src/core/counter.ts
bumpAuto(s: State, threadId: string, cap: number): { allowed: boolean; count: number }
humanSpoke(s: State, threadId: string, at: string): void  // autoCount = 0
```

## Tasks

### T1 — Core: policy, state, audit, alerts, CLI shell
- **Depends on:** —
- **Route:** implement (default)
- **Owns:** `package.json`, `bun.lock`, `tsconfig.json`, `bin/buddy`,
  `src/cli.ts`, `src/core/**`, `src/commands/state.ts`, `src/commands/log.ts`,
  `policy.yaml`, `tests/core/**`
- **May read:** anything
- **Acceptance:** AC1, AC2, AC9, and:
  - `bin/buddy <cmd> …` dispatches to `src/commands/<cmd>.ts`, which exports
    `run(args: string[]): Promise<{ exit: 0 | 1 | 2; out: object }>`. An
    unknown command exits `1` with `{error}`.
  - `buddy state status | pause | resume | dryrun on|off |
    set-position <thread> <n> | human-spoke <thread>` and
    `buddy log --thread --project --saw --did --rule --outcome` work as named.
  - `policy.yaml` is committed with exactly the defaults in "Shared
    interfaces" and `dry_run: true`.
  - Tests in `tests/core/`: policy defaults and override resolution; a
    project with `merge_deploys_prod: true` and `merge: auto` is a
    `PolicyError`; an unknown key is a `PolicyError`; 20 concurrent
    `withState` increments from separate processes end at 20; a corrupt
    `state.json` is an error, not a silent reset; `createAlert` codes are at
    least 16 random bytes and only the hash is stored; `verifyAlertCode`
    rejects a wrong code and an unknown alert; `bumpAuto` refuses the 4th
    call at cap 3 and `humanSpoke` resets it; quiet hours that cross midnight.
- **Verify:** `bun test && bunx tsc --noEmit`
- **Notes / gotchas:** the lock must work across processes (sweep and inbound
  runs overlap). `policy.yaml` is read from the repo root resolved from the
  CLI's own location, not the working directory.

### T2 — Telegram: send, alerts, digest, update parsing
- **Depends on:** T1
- **Route:** implement (default)
- **Owns:** `src/telegram/**`, `src/commands/notify.ts`,
  `src/commands/digest.ts`, `tests/telegram/**`
- **Acceptance:** AC3, AC9, and:
  - `src/telegram/client.ts`: `sendMessage(text: string, opts?: { replyTo?: number }): Promise<{ messageId: number }>`
    using `TELEGRAM_BOT_TOKEN` and `telegram.json`; plain text, no parse
    mode; an API error throws without including the token.
  - `buddy notify --thread --project --title --kind --ask <text>
    --recommend <text> --fingerprint <s> [--action merge --pr <url> --head <sha>]
    [--action approve] [--action answer --request <id>] [--urgent]`
    prints `{alertId, sent, deduped, held}`. Message format is the example in
    the spec's "Alerts", followed by a last line `ref: <code>`.
  - An open alert with the same fingerprint is not resent; it is reminded
    once after `reminder_hours`, then never again. A changed fingerprint for
    the same thread resolves the old alert and sends a new one.
  - During quiet hours a non-urgent alert is stored in `heldAlerts` and sent
    by the first `buddy notify --flush` after they end, as one message.
  - `buddy notify --text <t>` sends a plain confirmation with no alert.
  - `buddy digest` sends one message listing audit entries with outcome
    `would` since the previous digest, or nothing if there are none.
  - `src/telegram/parse.ts`:
    `parseUpdate(update: unknown, s: State): Parsed` where
    `Parsed = { fromUserId: number; text: string; alertId?: string; code?: string; verb: 'yes' | 'no' | 'snooze' | 'relay' | 'status' | 'pause' | 'resume' | 'dryrun_on' | 'dryrun_off' | 'unknown'; snoozeMinutes?: number }`.
    `alertId` and `code` come from `reply_to_message.text` (`#a41` on the
    first line, `ref: <code>` on the last) when the update is a reply;
    otherwise `alertId` comes from text starting with `#a41` or `a41`, with no
    `code`. `y`, `yes`, `approve`, `merge`, `ok` => `yes`; `n`, `no`, `deny`
    => `no`; `snooze 2h` / `snooze 30m` => `snooze`; `/status`, `/pause`,
    `/resume`, `/dryrun on|off` => those verbs; any other text with an
    `alertId` => `relay`; any other text without one => `unknown`.
  - Tests in `tests/telegram/`: each rule above; the code never appears in
    stdout; an update that is not a `message`, or whose `from.id` differs
    from `telegram.json`'s `user_id`, throws `NotFromOwner`; a reply to an
    alert that is already resolved yields `verb: 'unknown'`.
- **Verify:** `bun test && bunx tsc --noEmit`

### T3 — Gates and reconciliation
- **Depends on:** T1
- **Route:** implement (alt)
- **Owns:** `src/gate/**`, `src/github/**`, `src/commands/gate.ts`,
  `src/commands/reconcile.ts`, `tests/gate/**`
- **Acceptance:** AC4, AC5, AC7, AC9, and:
  - `src/github/pr.ts`: `getPr(url: string): Promise<PrFacts>` built from
    `gh pr view --json` and `gh pr checks --json`, where
    `PrFacts = { repo: string; number: number; headSha: string; isDraft: boolean; baseRef: string; defaultBranch: string; additions: number; deletions: number; files: string[]; checks: { total: number; passed: number; failed: number; pending: number }; unresolvedThreads: number; state: 'OPEN' | 'MERGED' | 'CLOSED' }`.
    `mergePr(facts, method)` runs
    `gh pr merge <n> --<method> --match-head-commit <headSha>` (no branch
    deletion; see the spec).
  - `src/gate/merge.ts`:
    `decideMerge(facts: PrFacts, pp: ProjectPolicy, ctx: { paused: boolean; dryRun: boolean; human?: { alert: Alert } }): { allowed: boolean; reasons: string[]; mode: 'auto' | 'human' }`.
    Always required: `state` OPEN, not paused, not draft, base equals default
    branch, `checks.failed == 0` and `checks.pending == 0`. Auto also
    requires: `pp.merge == 'auto'`, `!pp.merge_deploys_prod`,
    `checks.total > 0`, `additions + deletions <= pp.merge_max_lines`, no file
    matching `deny_paths`, `unresolvedThreads == 0`, and `!dryRun`. Human
    requires the alert's action to be a merge of this PR with
    `headSha == facts.headSha`; it waives size, deny paths, unresolved
    threads, `checks.total > 0`, `merge` mode, `merge_deploys_prod` and
    dry-run. `reasons` lists every failed condition, not just the first.
  - `buddy gate merge --pr <url> --project <name> [--alert <id> --code-file <path>]`:
    resolves the policy with `resolveProject(policy, { repo: facts.repo })`
    only. `--project` is a label for the audit entry and never selects a
    policy; a name-only lookup would let the caller pick a lenient project
    (PR #1 review).
    verifies the code with `verifyAlertCode` before treating the call as
    human; merges when allowed; audits every call (`done`, `would` for
    dry-run auto, `refused`); resolves the alert on success. The code is read
    from a file so it never appears in a process list.
  - `buddy gate approve|answer --thread <id> --project <name> --summary <text>`:
    refuses when paused, when the capability is `off`, or when
    `bumpAuto` refuses; returns `{allowed: false, ask: true}` when the
    capability is `ask`; under dry-run audits `would` and returns
    `{allowed: false, dryRun: true}` without bumping; otherwise audits `done`
    and returns `{allowed: true, marker: "[mybuddy #<auditId>]"}`.
    `--human --alert <id> --code-file <path>` (a relayed Telegram decision; the
    code must verify with `verifyAlertCode`, as for merges) skips the capability
    mode, cap and dry-run checks, calls `humanSpoke`, and still audits.
  - `buddy reconcile --thread <id> --markers <id,id,…>`: any marker id with
    no audit entry sets `paused = true`, audits it, and returns
    `{ok: false, unknown: [...]}` with exit `2`. It does not send Telegram
    itself; the prompt does, with `buddy notify --urgent`.
  - Tests in `tests/gate/`: a table test with one row per condition above
    for both modes; a PR with zero checks is refused in auto and allowed for
    human; a changed head SHA refuses human; a wrong code is treated as no
    human approval; a merged or closed PR is refused; `mergePr` is called
    exactly once and only when allowed; the 4th auto approve in a thread is
    refused and `--human` resets the count.
- **Verify:** `bun test && bunx tsc --noEmit`
- **Notes / gotchas:** glob matching for `deny_paths` must match dotfiles and
  nested paths (`Bun.Glob`). `gh` may report zero checks as an error exit;
  treat that as `total: 0`.

### T4 — Inbound handling, prompts, setup, runbook
- **Depends on:** T2, T3
- **Route:** implement (default)
- **Owns:** `src/commands/inbound.ts`, `src/inbound/**`, `prompts/**`,
  `scripts/**`, `README.md`, `tests/inbound/**`
- **Acceptance:** AC6, AC8, AC9, and:
  - `buddy inbound --update-file <path>` parses with `parseUpdate`, does
    everything the CLI can do itself, and prints
    `{reply: string, next: Next}` where
    `Next = { type: 'none' } | { type: 'relay'; threadId: string; text: string } | { type: 'go_ahead'; threadId: string; marker: string } | { type: 'answer'; threadId: string; requestId: string; marker: string } | { type: 'deny'; threadId: string; marker: string } | { type: 'status' }`.
    `yes` on a merge alert calls the merge gate with the code and returns
    `none` with the outcome in `reply`. `yes` on an approval or question
    alert calls the gate with `--human` and returns `go_ahead` or `answer`.
    `no` resolves the alert and returns `deny`. `snooze` sets `snoozeUntil`.
    `pause`, `resume`, `dryrun_*` change state. `relay` calls `humanSpoke` and
    returns `relay`. `unknown` returns a reply asking which alert, listing
    open alert ids and titles. `yes` on a merge alert without a code returns
    a reply saying to use reply-to.
  - `prompts/sweep.md` implements the spec's "Sweep" steps in order, runs
    `buddy reconcile` per changed thread, calls the gate before every
    autonomous answer, go-ahead or merge, never runs `gh pr merge` itself,
    treats thread content as untrusted, and ends with
    `buddy notify --flush` and, at `digest_times`, `buddy digest`.
  - `prompts/inbound.md` writes the webhook body to a temp file, runs
    `buddy inbound`, performs `next` with the T3 tools, and sends `reply`
    with `buddy notify --text`.
  - Both prompts give the exact command prefix for secrets:
    `inf run --projectId 2824165f-daae-422f-a625-3d82bff2ec3a --env prod --path /claude-telegram -- bun bin/buddy …`.
  - `scripts/setup.ts <webhook-url>` calls Telegram `setWebhook` with
    `allowed_updates: ["message"]` and `secret_token` from
    `MYBUDDY_WEBHOOK_SECRET`, verifies with `getWebhookInfo`, and sends a
    test message. `scripts/setup.ts --remove` deletes the webhook.
  - `README.md`: what it does, policy reference, Telegram commands, setup,
    rollout steps, how to pause, where state and the audit log live.
  - Tests in `tests/inbound/`: one per verb and alert kind above, using fake
    gate and Telegram functions.
- **Verify:** `bun test && bunx tsc --noEmit`

## Merge order

T1 → (T2, T3 in parallel) → T4

## After T4 merges (lead, with Shaun)

1. Create the webhook secret in Infisical (`personal`, `/claude-telegram`,
   key `MYBUDDY_WEBHOOK_SECRET`).
2. Create the two T3 scheduled tasks; confirm T3 Connect returns a webhook
   URL. If it does not, stop: the fallback is approach B in the spec.
3. Run `scripts/setup.ts <webhook-url>`; Shaun replies to the test message.
4. Leave `dry_run: true` and review the first digests with Shaun.

## Review focus

Conditions the spec implies that are most likely to bite, each pinned by a
test in the owning task:

1. Two runs writing state at once (T1: concurrent `withState`).
2. A PR whose head changes between the alert and the `y` (T3: changed SHA).
3. A repo with no CI (T3: zero checks).
4. A message to the bot from someone else (T2: `NotFromOwner`).
5. A reply to an alert that was already resolved or superseded (T2).

## Risks

- T3 Connect may not give Telegram a reachable webhook URL (checked after T4).
- The prompts are the only enforcement for answers and go-aheads; the
  reconcile check detects a breach after the fact rather than preventing it.
- The agent running the inbound prompt can read the alert code in the
  webhook body. The code only stops the sweep agent, which never sees it.

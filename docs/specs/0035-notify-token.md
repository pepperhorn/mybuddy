# 0035 — `buddy notify` works from an ordinary shell

- **Status:** reviewed, waiting for the owner's approval
- **Ledger:** 0035 · **Plan:** ../plans/0035-notify-token.md
- **Author:** lead · **Date:** 2026-12-31
- **Autonomy:** gated

## Problem

`buddy` reads `TELEGRAM_BOT_TOKEN` only from its environment (`src/telegram/client.ts`). The sweep and inbound tasks run it under `inf run`, which supplies the token. The ph-orch kit's `orch-ledger` runs `./bin/buddy notify --text …` from the lead's ordinary shell, so every "waiting on the owner" message from there fails with `Missing or invalid TELEGRAM_BOT_TOKEN`.

## Goals

- G1. `./bin/buddy notify --text <message>` sends from an ordinary shell on the Mybuddy host, with no change to the caller. This is the form `orch-ledger` uses.
- G2. The token never appears in output, logs, arguments or files.

## Non-goals

- **No other use of Telegram gets the fallback.** `notify --text "Urgent: …"`, typed alerts, `--flush`, inbound, reconcile, alert closing and digests still need the token in their environment. They take the state lock or run under `inf run` already.
- No change to `orch-ledger`, to who may run `buddy notify`, or to what a message authorises.
- No stored or cached copy of the token.

## Behaviour

"Plain text" below means `notify --text <message>` whose message doesn't start with `Urgent:`. It takes no state lock.

1. **Token in the environment:** nothing changes, and `inf` isn't run. A token that is there but malformed is the same error as today, not a reason to fetch another.
2. **Plain text with no token, or an empty one:** the message and `telegram.json` are checked first, as today. Then `notify` reads `secrets.json` from the state directory: `{"project_id": "…", "env": "…", "path": "…"}`, all non-empty strings.
3. It runs `inf run` once with those values as separate arguments, around a fixed `sh -c` helper. The helper prints `$TELEGRAM_BOT_TOKEN` with the shell's built-in `printf`, so the value is never an argument, and fails if the variable is missing or empty. The helper never runs `buddy`, so there is no loop.
4. **Reading the result:** stdin is closed, stderr is discarded and stdout goes to a private pipe, of which at most 64 KB is read. A result counts only if the process exited 0 **and** its output ended. A failure wins over anything that looks like a token. Exactly one line in the token's format is accepted, because `inf` can print lines of its own.
5. **Time limit:** 12 seconds for exit and end of output together. The child runs in its own process group. At the limit, and after every other ending, that whole group is killed with `SIGKILL`. With Telegram's own 10-second limit, the command ends within 25 seconds, inside `orch-ledger`'s 30.
6. **Telegram requests never log their URL**, which contains the token. Every request sets `verbose: false`, because `BUN_CONFIG_VERBOSE_FETCH` in the caller's shell would otherwise print it to stderr. This applies to all `buddy` commands and `scripts/setup.ts`.
7. **Errors** are one JSON object with exit 1, as today, and never contain output from `inf`:

| Case | `error` |
|---|---|
| `secrets.json` missing or invalid | `No TELEGRAM_BOT_TOKEN, and secrets.json in the state directory is missing or invalid` |
| `inf` missing, failing, too slow or too long | `Could not get TELEGRAM_BOT_TOKEN through inf run` |
| no single valid token came back | `inf run returned no valid TELEGRAM_BOT_TOKEN` |

8. Exit codes are `notify`'s own. Only the helper runs under `inf run`, so its habit of turning every failure into 1 can't reach the caller.

**Setup:** the owner's host needs `secrets.json` once. The operating docs describe it with placeholders. The lead creates the file on the live host after the merge, as part of the owner's approval.

## Constraints

- **Expected tripwire: secrets.** The owner approves this spec before work starts, and decides the merge.
- A state directory without a valid `telegram.json`, such as a fresh one in a worktree, stops before any fetch.
- The repository is public: the real project id, environment and path stay out of code, tests and docs.
- Any process on this host that can run `inf` can already get this token. The fallback makes sending easier but grants nothing new.
- A process that leaves the group on purpose (`setsid`) isn't covered. Neither `inf` nor the helper does that.
- No new dependency. Verify with `bun run ci`. Tests use a fake `inf` on `PATH` and a fake Telegram. A real message needs the owner's OK first.

## Acceptance criteria

- [ ] **AC1** — With no token in the environment and a valid `secrets.json`, `./bin/buddy notify --text x` runs the fake `inf` once with the configured values and sends once. The JSON and exit code are those of a run with the token present.
- [ ] **AC2** — With a token in the environment, `inf` never runs, also when the token is malformed.
- [ ] **AC3** — Each error in the table is returned exactly, with exit 1, one JSON object and one `inf` run at most. Cases: no `inf`; a non-zero exit after printing a valid token; a missing and an empty variable; two tokens; output over the limit. With no valid `telegram.json`, today's error is returned and `inf` never runs.
- [ ] **AC4** — Two fakes end within the time limit with a safe error, and none of their processes is left: one that ignores `SIGTERM`, and one that exits 0 while a child keeps the pipe open.
- [ ] **AC5** — A distinctive fake token appears in no stdout, stderr, state file, audit entry or process argument, on success, on every failure in AC3, and when the Telegram request fails. This also holds with `BUN_CONFIG_VERBOSE_FETCH` set to `1` and to `curl`.
- [ ] **AC6** — With no token and a valid `secrets.json`, none of these runs `inf`: an `Urgent:` text, a typed alert, `--flush` with a held alert, inbound's own notice, reconcile's alarm, and a digest with content.
- [ ] **AC7** — `bun run ci` passes. The operating docs explain `secrets.json` with placeholders.

## Open questions

None.

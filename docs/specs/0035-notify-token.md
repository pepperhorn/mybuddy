# 0035 — `buddy notify` works from an ordinary shell

- **Status:** draft
- **Ledger:** 0035 · **Plan:** ../plans/0035-notify-token.md
- **Author:** lead · **Date:** 2026-12-31
- **Autonomy:** gated

## Problem

`buddy` reads `TELEGRAM_BOT_TOKEN` only from its environment (`src/telegram/client.ts`). The sweep and inbound tasks run it under `inf run`, which supplies the token. The ph-orch kit's `orch-ledger` runs `./bin/buddy notify --text …` from the lead's ordinary shell, so every "waiting on the owner" message from there fails with `Missing or invalid TELEGRAM_BOT_TOKEN`.

## Goals

- G1. `./bin/buddy notify` sends from an ordinary shell on the Mybuddy host, with no change to the caller.
- G2. The token never appears in output, logs, arguments or files.

## Non-goals

- No other `buddy` command gets the fallback. Gates, inbound, alerts closing and digests still need the token in their environment.
- No change to `orch-ledger`, to who may run `buddy notify`, or to what a message authorises.
- No stored or cached copy of the token.

## Behaviour

1. **Token in the environment:** nothing changes, and `inf` isn't run. A token that is there but malformed is the same error as today, not a reason to fetch another.
2. **No token, or an empty one:** `notify` reads `secrets.json` from the state directory: `{"project_id": "…", "env": "…", "path": "…"}`, all non-empty strings. It then runs `inf run` with those values as separate arguments, around a small command that hands back only `TELEGRAM_BOT_TOKEN`, and uses the result for this one process.
3. It fetches **at most once per process**, and the command under `inf run` is never `buddy`, so it can't loop.
4. The fetch happens before the state lock is taken, and only when something is about to be sent. It has a 12-second limit, after which the child and its children are stopped. With Telegram's own 10-second limit, `notify --text` ends within 25 seconds, inside `orch-ledger`'s 30.
5. `inf` may print its own lines around the value. Exactly one line in the token's format is accepted. None, or more than one, is an error.
6. **Errors** are one JSON object with exit 1, as today, and never contain output from `inf`:

| Case | `error` |
|---|---|
| `secrets.json` missing or invalid | `No TELEGRAM_BOT_TOKEN, and secrets.json in the state directory is missing or invalid` |
| `inf` missing, failing or too slow | `Could not get TELEGRAM_BOT_TOKEN through inf run` |
| no usable token came back | `inf run returned no valid TELEGRAM_BOT_TOKEN` |

7. Exit codes are `notify`'s own. Only the fetch runs under `inf run`, so its habit of turning every failure into 1 can't reach the caller.

**Setup:** the owner's host needs `secrets.json` once. The operating docs describe it with placeholders. The lead creates the file on the live host after the merge, as part of the owner's approval.

## Constraints

- **Expected tripwire: secrets.** Approving this spec covers the work. The owner still decides the merge.
- `telegram.json` is still checked first. A test or worktree with its own state directory therefore stops before any fetch.
- The repository is public: the real project id, environment and path stay out of code, tests and docs.
- Any process on this host that can run `inf` can already get this token. The fallback makes sending easier but grants nothing new.
- No new dependency. Verify with `bun run ci`. Tests use a fake `inf` on `PATH` and a fake Telegram. A real message needs the owner's OK first.

## Acceptance criteria

- [ ] **AC1** — With no token in the environment and a valid `secrets.json`, `./bin/buddy notify --text x` runs the fake `inf` once with the configured values and sends once. The JSON and exit code are those of a run with the token present.
- [ ] **AC2** — With a token in the environment, `inf` never runs, also when the token is malformed.
- [ ] **AC3** — Each error in the table is returned exactly, with exit 1, one JSON object and one `inf` run at most. An `inf` that hangs is stopped with its children, within the limit.
- [ ] **AC4** — A distinctive fake token appears in no stdout, stderr, state file, audit entry or process argument, on success and on every failure, also when `inf` prints it with an error.
- [ ] **AC5** — A `notify` refusal still exits 2, and a run with nothing to send doesn't run `inf`.
- [ ] **AC6** — Another command that needs Telegram (`digest`) still fails without a token, and never runs `inf`.
- [ ] **AC7** — `bun run ci` passes. The operating docs explain `secrets.json` with placeholders.

## Open questions

None.

# Plan 0035 — `buddy notify` works from an ordinary shell

- **Spec:** ../specs/0035-notify-token.md
- **Base:** main, after 0032 has merged (it creates `docs/operations.md`)
- **Verification (whole item):** `bun run ci`

## Approach

`createTelegramApi` already takes the token reader as an argument. Let that reader be asynchronous. The plain `--text` branch of `notify`'s `run` is the only place that uses a sender whose reader falls back to a small new module. Every other call keeps today's reader. `sendMessage` checks the text and `telegram.json` before it asks for the token, so the fetch comes last.

## Verification risks

- **The token leaks.** Must not break: no output from `inf` and no request URL reaches stdout or stderr. The check is AC5. It must fail when `verbose: false` is removed, and when the module's error passes on the child's output.
- **The child outlives the command.** The check is AC4. It must fail when only the direct child is killed, or when only its exit is awaited.

## Tasks

### T1 — Token fallback for `notify`
- **Depends on:** 0032
- **Stands alone:** yes
- **Kind:** impl
- **Risk:** high
- **Owns:** `src/telegram/token.ts` (new), `src/telegram/client.ts`, `src/commands/notify.ts`, `scripts/setup.ts` (the `verbose` option only), `tests/telegram/token.test.ts` (new), `tests/telegram/telegram.test.ts` and `tests/inbound/setup.test.ts` (only assertions on request options), `docs/operations.md`
- **Acceptance:** AC1–AC7
- **Verify:** `bun run ci`
- **Notes / gotchas:** `inbound.ts` calls `notify`'s `run` for typed notices and may pass no sender, and `reconcile.ts` uses the shared client. Neither may reach the fallback, so keep it inside the plain `--text` branch and don't make it the client's default. `clearAlertKeyboard` keeps today's reader. `RequestInit` has no `verbose`: type those options as `BunFetchRequestInit`, and check them in tests with `toHaveProperty`. 0033 also edits `notify.ts`, so the two don't run at the same time.

## Merge order
T1

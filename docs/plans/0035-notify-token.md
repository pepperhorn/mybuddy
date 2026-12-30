# Plan 0035 — `buddy notify` works from an ordinary shell

- **Spec:** ../specs/0035-notify-token.md
- **Base:** main, after 0032 has merged (it creates `docs/operations.md`)
- **Verification (whole item):** `bun run ci`

## Approach

`createTelegramApi` already takes the token reader as an argument. `notify` gets a sender whose token is read from the environment, or else fetched once through a small new module. Every other command keeps today's reader.

## Verification risks

- **The token leaks through an error.** Must not break: nothing from `inf` reaches the output. The check is AC4 with an `inf` that prints the token and fails. It must fail when the module's error passes the child's output on.

## Tasks

### T1 — Token fallback for `notify`
- **Depends on:** 0032
- **Stands alone:** yes
- **Kind:** impl
- **Risk:** high
- **Owns:** `src/telegram/token.ts` (new), `src/telegram/client.ts`, `src/commands/notify.ts`, `tests/telegram/token.test.ts` (new), `docs/operations.md`
- **Acceptance:** AC1–AC7
- **Verify:** `bun run ci`
- **Notes / gotchas:** `clearAlertKeyboard` in `notify.ts` also calls Telegram, so it needs the same reader. `gate.ts`, `inbound.ts`, `digest.ts` and `alert.ts` must not change. `inbound.ts` and `reconcile.ts` call into Telegram too, `inbound.ts` through `notify`'s `run`, so the fallback belongs to the `notify` command as started from the CLI. 0033 also edits `notify.ts`, so the two don't run at the same time.

## Merge order
T1

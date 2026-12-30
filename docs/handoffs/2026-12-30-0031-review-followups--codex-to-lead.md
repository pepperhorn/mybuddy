# Handoff 0031 — Review follow-ups from Codex to lead

- **Date** 2026-12-30
- **Type** Return
- **Ledger** 0031 · S42, S43, S44 · Quick task
- **Dispatch** [Lead handoff](2026-12-30-0031-review-followups--lead-to-codex.md)
- **Branch** `orch/0031-review-followups` · Worktree created by T3
- **Base** `b25cdd3f57f3f63ce9f00b237607e7ab12948dbb`
- **Implementation** `bc808f6239be03d0ba6552c045136645badb0ee2`
- **PR** [Draft PR #40](https://github.com/pepperhorn/mybuddy/pull/40) against `main`
- **Outcome** Done

## Goal and scope

Complete the three review follow-ups in [log.ts](../../src/commands/log.ts), [log.test.ts](../../tests/commands/log.test.ts), [README.md](../../README.md), and the new case in [telegram.test.ts](../../tests/telegram/telegram.test.ts). The two 0031 handoff files are also in scope. The approval path and digest renderer are outside this task.

## Proof of done

- **S42.** The real `bin/buddy log` returned the original detail with the `Usage:` prefix for all six malformed calls in the new CLI test, including unknown flags, missing values, and invalid outcomes. The dispatched base failed all six prefix checks. A valid call stored an agent audit entry matching the CLI output, and a partial audit file still returned `Incomplete last line in audit.jsonl`. Both of those checks also passed on the dispatched base.
- **S43.** The README now identifies the current user's home from the passwd database and explains that the caller's `HOME` has no effect. Verified against [bin/buddy-verify](../../bin/buddy-verify), which gets the home by UID and supplies it to the verifier in a clean environment.
- **S44.** The test captures a single 4,096-character digest with 20 full-width closure rows, the longest close label, the longest edit status, one dry-run row, and an overflow marker for 29 more. Temporarily lowering the test assertion to 4,095 made it fail with `Received: 4096`. Restored the assertion to `TELEGRAM_TEXT_LIMIT`.
- **CI.** `bun run ci` passed with 425 tests and a clean TypeScript check. CLI subprocesses and the CI run used temporary home and state directories. Telegram sends went to the test stub. The CLI tests are the running fixture for the changed command.

## Verify with

```bash
verify_dir=$(mktemp -d)
HOME="$verify_dir" MYBUDDY_STATE_DIR="$verify_dir/state" bun run ci
```

Use the same environment for `bun run ci --report` on the clean published head.

## Decisions made

Reused `parseFlags` so `buddy log` follows the same error format as the gate commands. The CLI tests compare the original flag details with the prefix added. The digest test uses the longest label from `alertCloseLabels` so the fixture follows label changes.

## Review and open questions

The lead owns cross-model review. No open implementation questions. GBrain project context checked in `projects/mybuddy`.

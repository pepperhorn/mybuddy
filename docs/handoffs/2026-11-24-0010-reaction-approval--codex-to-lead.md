# Handoff 0010 — One-tap Telegram approval (Codex → lead), round 2

- **Date** 2026-11-24
- **Type** Return
- **Ledger** [0010](../wip/LEDGER.md) · **Spec** [One-tap buttons](../specs/0001-thread-supervisor.md#one-tap-buttons-decided-2026-11-24) · **Plan** None for this quick item
- **Branch** `orch/0010-reaction-approval` · **Worktree** `/home/shaun/.t3/worktrees/mybuddy/t3-002a9806-26a6b82a12908322`
- **PR** [Draft #13](https://github.com/pepperhorn/mybuddy/pull/13)
- **Base** `origin/main` at `af80608` · **Ack** `7d13c06` · **Implementation** `2da901678a40d3a1132201f1c8c3d772bb0cb153`
- **Port** None
- **Status** Closed

## Goal

An owner taps Approve or Decline on a single Telegram alert and gets the effect and confirmation of a verified reply. [Round 2 dispatch](2026-11-24-0010-reaction-approval--lead-to-codex.md)

## Scope

- **In** Telegram client and parser, notification keyboard lifecycle, inbound dispatch, webhook allowlist, tests, and README setup.
- **Owned changes** `src/telegram/{client,parse}.ts`, `src/commands/{inbound,notify}.ts`, `scripts/setup.ts`, `tests/inbound/{inbound,setup}.test.ts`, `tests/telegram/telegram.test.ts`, `README.md`, and the two 0010 handoffs.
- **Reserved for lead** The live webhook registration, T3 task filters, and merge.

## Acceptance criteria

- Single alerts carry Decline and carry Approve when a verified yes can act on the alert. A single alert released after quiet hours also gets buttons. Batches, reminders, digests, status messages, and plain notices carry none. The button data is exactly `y` or `n`.
- Inbound validates owner, chat, original bot message ID and code, and open, unheld alert state before handing off to the existing verified yes/no decision. Tests compare both tap verbs with proven replies for merge, approval, answer, and attention alerts. They check the marker audit source, cap reset, exact merge head, and refusal when an alert goes stale during GitHub reads.
- Telegram gets an acknowledgement for every callback with an ID. A callback to a resolved, held, or unknown alert gets “Already handled.” An acknowledgement failure is visible as `callbackAnswer: "failed"`. The inbound prompt already sends the CLI's `reply` once, so the acknowledgement uses a separate, fixed “Received” toast and the prompt needs no edit.
- A successful tap or reply removes the keyboard after the resolution is committed. Sweep supersession does the same. An edit failure leaves the decision and its confirmation intact.
- Setup fixtures verify registration and order-independent read-back of exactly `message` and `callback_query`. README describes buttons, their exclusions, reactions, and the filter change that lets both update types reach the CLI.

## Verify with

```sh
bun install && bun test && bunx tsc --noEmit
git diff --check origin/main...HEAD
git diff --stat origin/main...HEAD
```

## Decisions made

- Button delivery records a boolean `telegramKeyboard` on the alert through the existing extensible state format. Cleanup only edits messages that received a keyboard. Older state requires no migration.
- Callback proof comes from the same original message text and stored hash used for replies. Text replies keep their existing semantics. Callback declines also require proof, so a fabricated callback cannot get the weaker behavior permitted for a typed alert ID.
- Keyboard cleanup runs outside the state lock. For gated decisions, it reads the current saved status before editing. The default Telegram client sanitizes callback-answer and edit errors just like send errors. [Telegram Bot API](https://core.telegram.org/bots/api#callbackquery)

## Known gotchas

- GBrain project context came from `projects/mybuddy`. The current repo spec records Shaun's round 2 decision.
- Review against the current code rather than the superseded round 1 return. The checked-out spec's “One-tap buttons” section governs item 0010.

## Open questions

None for implementation. The live webhook registration and filter changes are pending lead rollout.

## Return

- **Outcome** Done and verified with local fixtures.
- **Verification output** Bun checked 7 installs across 8 packages. Tests reported 273 pass, 0 fail, 1569 assertions in 13 files. TypeScript exited 0.
- **Follow-up** After review and Shaun's approval, the lead can configure the webhook to deliver callbacks and verify an owner tap end to end.

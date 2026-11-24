# Handoff for 0007 — Telegram reply wording (Codex to lead)

- **Date** 2026-11-24 · **Type** return · **Status** closed · **Outcome** done
- **Task** [Dispatch and acceptance criteria](2026-11-24-0007-telegram-reply-wording--lead-to-codex.md) · [Supervisor spec](../specs/0001-thread-supervisor.md#inbound)
- **Branch** `orch/0007-telegram-reply-wording` · **Worktree** `/home/shaun/.t3/worktrees/mybuddy/t3-2f140ac5-4c7991b809bdcc75`
- **Base** `7d70174` · **Dispatch** `60a8ea5` · **Ack** `31de4e8` · **Implementation** `cd6db3f` · **PR** [Draft by head branch](https://github.com/pepperhorn/mybuddy/pulls?q=is%3Apr+head%3Aorch%2F0007-telegram-reply-wording)
- **GBrain context** Mybuddy (`default:projects/mybuddy`) describes the two-way Telegram relay. The dispatch supplied the decisions for 0007.

## Goal and scope

Improve the reply instructions and handle Y and N on thread attention alerts. The implementation touches only `src/commands/inbound.ts`, `tests/inbound/inbound.test.ts`, and the two task handoffs. Item 0006 owns the overlapping README, prompt, prompt test, and CLI files. The existing inbound prompt already sends a `relay` result with its marker.

## Acceptance and outcome

- Plain Y with open alerts explains how to swipe or long-press the alert, choose Reply, and send y, n, or text. It lists the existing alerts and retains the existing audit shape, exit 0, and `next.type: "none"`. An empty list gives only “No open alerts.”
- A verified Y relays the saved recommendation verbatim when it is nonblank and passes the existing code redactor. The command records an owner relay, resets the cap, and resolves the alert. The test passes the returned marker to the real `buddy reconcile` command handler and verifies that a second Y cannot relay again.
- A typed ID or mismatched proof refuses with exit 2. An absent or blank recommendation, or one containing this or another alert's code, keeps the alert open and asks for the text to send.
- N resolves a thread attention alert with a “Dismissed” confirmation and no thread action. The existing action-alert and status-notice paths are covered by tests. The fallback list and relay tests verify that known proof codes stay out of replies and relay output.

## Verification

```bash
bun install && bun test && bunx tsc --noEmit
git diff --check main...HEAD
git diff --stat main...HEAD
```

```text
bun install v1.4.4 (38afee6c8)
Checked 7 installs across 8 packages (no changes)
bun test v1.4.4 (38afee6c8)
255 pass
0 fail
1215 expect() calls
Ran 255 tests across 13 files. [7.56s]
bunx tsc --noEmit exited 0
```

Verification used temporary state and test doubles for external delivery. Live Telegram and T3 delivery were outside this run.

## Decisions made

- A verified Y with an unusable recommendation still resets the thread's action cap, preserving the existing verified-reply behavior. A typed ID continues to identify an alert for a denial or dismissal, and only verified proof resets the cap.
- A quiet dismissal records `inbound.no` without a thread-action marker. Recommendation relays use `inbound.relay` and its existing reconciliation contract.

## Follow-ups

Replace the Y and N rows under README's “Telegram” heading with these lines after coordinating with item 0006.

```markdown
| `y`, `approve`, `merge` | Reply to the original alert message for code proof. Y approves the proposed action. For a thread attention alert, Y sends its saved recommendation to the thread. A question approval sends the recommendation shown in the alert, up to 1,500 characters. If a question has no saved answer, reply with the answer in words. If a thread attention alert has no recommendation to send, reply with the text you want sent. |
| `n`, `deny` | Resolve the alert. Mybuddy tells the thread Shaun declined a proposed action. A thread attention alert is dismissed without a thread message. |
```

Replace “Use the original alert for an approval or a cap reset.” with this sentence.

```markdown
Reply to the original alert to approve an action, send its recommendation with `y`, or reset the action cap.
```

**Open questions** None.

# Handoff for 0003 — Sweep and status cover top-level threads only

- **Date** — 2026-11-24
- **Type** — return from Codex to the lead
- **Ledger** — 0003
- **Branch** — `orch/0003-sweep-top-level-threads`
- **Worktree** — `/home/shaun/.t3/worktrees/mybuddy/t3-2919a81e-3f2088f0f25d9866`
- **Base commit** — `4b815cb`, plus dispatch commit `e4cc693`
- **PR** — [Draft PR #6 against `main`](https://github.com/pepperhorn/mybuddy/pull/6)
- **Status** — Implementation complete

## Goal

Keep delegated child threads out of the Mybuddy sweep and Telegram
`/status`. Document how scheduled tasks should use the current prompts
and policy from the main checkout.

## Context

- [Supervisor spec](../specs/0001-thread-supervisor.md#sweep)
- [Dispatch handoff and receiver acknowledgement](2026-11-24-0003-sweep-top-level-threads--lead-to-codex.md)
- GBrain project page `projects/mybuddy` records the T3 interval and webhook
  task design and the main checkout path. The path matches `git worktree list`.

## Scope

- Owned implementation files are `prompts/sweep.md`, `prompts/inbound.md`,
  `README.md`, and the prompt regression test in `tests/inbound/prompts.test.ts`.
- This task covers repository prompts and documentation. Live task settings,
  Telegram registration, `scripts/setup.ts`, and `src/` are outside its scope.

## Acceptance criteria

- [x] The sweep requests `includeSubagents: false` and `limit: 25`, follows
  `nextCursor`, and drops every row with a non-null `parentThreadId`
  before reading activity. The prompt explains that parents handle their children.
- [x] `/status` applies the same paging and child filters before counting threads.
- [x] Both README task prompts specify the absolute path of the main checkout
  and explain why it is needed. The README describes the top-level scope.
- [x] The required webhook filter table covers sender, chat, and text. The
  runbook describes URL-token authentication and optional header filtering,
  including where T3 stores that filter value.
- [x] The diff contains only owned implementation and handoff files.

## Verify with

```sh
bun install
bun test && bunx tsc --noEmit
git diff --check main...HEAD
git diff --stat main...HEAD
```

## Return

- **Outcome** — Done
- **Commits** — Acknowledgement `5d36187`, implementation `fe822f284dd3d1faf506fa7a907135814d9bbb1f`
- **Verification output**

  ```text
  7 packages installed [50.00ms]
   245 pass
   0 fail
   1150 expect() calls
  Ran 245 tests across 13 files. [7.29s]
  Verification exit: 0
  ```

  TypeScript completed with no diagnostics. The new prompt regression test
  also failed against the original sweep prompt, as expected.
- **Decisions made** — Both paths keep following the T3 cursor after filtering
  a page. The cursor comes from T3 and a page with zero eligible rows can
  still have a successor. The README uses a placeholder so the operator can
  insert the absolute checkout path on the task host.
- **Open questions** — None.
- **Follow-ups** — Live T3 tasks and Telegram delivery were outside the
  implementation. The lead owns any rollout or live verification.
- **For GBrain** — Scheduled task worktrees can retain older prompts and
  policy. Give both tasks the main checkout's absolute path so subsequent
  runs pick up merged updates.

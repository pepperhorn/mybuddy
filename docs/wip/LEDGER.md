# WIP Ledger

> Single writer: the **lead**, on the main branch only. Implementers report status through their return handoff.
> Status: proposed · specced · planned · dispatched · in-review · changes-requested · ready · merged · closed · blocked · parked
> Waiting on: `child <taskId>` · `review <taskId>` · `ci` · `human: <why>` · `lead: <next action>`. Set it on every status change. A row needs the lead when it starts with `lead`, or when it's empty and Status is dispatched, in-review, changes-requested, ready, or merged. The lead's Stop hook won't let the lead end its turn while any row needs it.
> Autonomy: `gated` · `item` · `e2e`, the level the human set for the item. Empty means `gated`, and quick items are always `gated`. See `LEAD.md`, Autonomy.
> GBrain: the Log line that closes a row ends with `GBrain: <slugs>`, `GBrain: none` (nothing worth keeping) or `GBrain: pending` (unreachable, still to write back).
> Type: normal items have a spec and plan. Quick items have the title prefix `[quick]` (no spec or plan, a short handoff). PRs adopted by `orch-sweep` have the prefix `[pr]`.

Next ID: 0037

## Active

| K | Title | Status | Waiting on | Autonomy | Owner (provider/model) | Branch | PR | Worktree | T3 task/thread | Spec | Plan | Latest handoff | Updated |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 0036 | [quick] MIT license, with a link in the README | proposed | deps: 0032 (its new README gets the link) | gated | | | | | | | | | 2026-12-31 |
| 0035 | `buddy notify` loads its own Telegram token when the caller has none | proposed | human: approve spec 0035 (how buddy notify gets its token) | gated | | | | | | [spec](../specs/0035-notify-token.md) | [plan](../plans/0035-notify-token.md) | | 2026-12-31 |
| 0034 | [quick] `merge: ask` as the default for repos without ph-orch | proposed | deps: 0032, 0036 (all touch README.md) | gated | | | | | | | | | 2026-12-31 |
| 0033 | Merge alerts from the kit's gate records | proposed | human: approve the direction of spec 0033 after 3 review rounds | gated | | | | | | [spec](../specs/0033-merge-records.md) | [plan](../plans/0033-merge-records.md) | | 2026-12-31 |
| 0032 | [quick] README for newcomers; operating detail moves to docs/operations.md | ready | human: approve merge of https://github.com/pepperhorn/mybuddy/pull/41 | gated | codex / gpt-6.2-sol | orch/0032-readme | https://github.com/pepperhorn/mybuddy/pull/41 | created by T3 | | | | [dispatch](../handoffs/2026-12-31-0032-readme--lead-to-codex.md) | 2026-12-31 |

## Done / closed

| K | Title | PR | Merged | Notes |
|---|---|---|---|---|
| 0031 | [quick] `buddy log` flag errors are `Usage:` errors; README names the passwd home; worst-case digest length test (S42, S43, S44) | [#40](https://github.com/pepperhorn/mybuddy/pull/40) | 2026-12-30 (b3293f8) | 1 review round (claude-opus-5-6, approve, pullrequestreview-6554998875); self-started (low, two-way); `bun run ci` on main: 425 pass; tsc clean |
| 0030 | [quick] buddy-verify reads home from passwd, not HOME (S37) | [#38](https://github.com/pepperhorn/mybuddy/pull/38) | 2026-12-30 (386144b) | 1 review round (claude-opus-5-6, approve, pullrequestreview-6554898543); high risk, Shaun approved ("3 ok"); +117 −28; forged absolute HOME: verified:true on base, false on head; new residual recorded in spec 0026 (caller's own mount namespace); `bun run ci` on main: 416 pass; tsc clean |
| 0028 | [quick] Flag errors from gate/reconcile are `Usage:` errors (S39) | [#39](https://github.com/pepperhorn/mybuddy/pull/39) | 2026-12-30 (28da245) | 1 review round (claude-opus-5-6, approve, pullrequestreview-6554885712); Shaun's request; +101 −9; `bun run ci` on main passed |
| 0029 | [quick] Green-lights note names free-text Telegram replies; digest comment fixed (S40, S41) | [#37](https://github.com/pepperhorn/mybuddy/pull/37) | 2026-12-30 (9a2b3ff) | 1 review round (claude-opus-5-6, approve, pullrequestreview-6554882134); Shaun's request; +62 −4; `bun run ci` on main: 400 pass |
| 0027 | [quick] Daily count of merge green lights (digest line + `buddy approvals`) | [#36](https://github.com/pepperhorn/mybuddy/pull/36) | 2026-12-30 (a9d09d5) | 1 review round (claude-opus-5-6, approve, pullrequestreview-6552208384); Shaun's own request; +286 −7; `bun run ci` on main: 400 pass; tsc clean |
| [pr] | Sweep doesn't stop on usage errors or one failed Telegram send | [#35](https://github.com/pepperhorn/mybuddy/pull/35) | 2026-12-29 (1e06fa3) | Opened and merged from the sweep thread; +30 −1; reviewed by DeepSeek V4 Pro (approve); adopted into the ledger 2026-12-30; review gap → S39 |
| 0026-t5 | ph-orch kit v9: verified Mybuddy relays count as the human's decision (B) | [ph-orch#14](https://github.com/pepperhorn/ph-orch/pull/14) | 2026-12-05 (750d8a4, pepperhorn/ph-orch) | 2 review rounds (r1: a verified approval must lift the merge limits for that PR/head; orch-init still said v8); Shaun requested it, incl. the kit change; +28 −4; kit main: hooks-test 162 pass, context-test 6 PASS. Repos pick it up on their next kit upgrade |
| 0026-t7 | [quick] The ph-orch merge-approval relay works in dry run | [#34](https://github.com/pepperhorn/mybuddy/pull/34) | 2026-12-05 (142f180) | 1 review round; Shaun chose "Relay ok in dry run"; 81 changed lines, approve; `bun run ci` on main: 389 pass; tsc clean |
| 0026-t6 | [quick] `buddy-verify` ignores BUN_OPTIONS, an inherited MYBUDDY_STATE_DIR and a relative HOME (PR #30 review r2) | [#33](https://github.com/pepperhorn/mybuddy/pull/33) | 2026-12-05 (7a9c3db) | 2 review rounds (r1: relative HOME forged a result → refused); part of Shaun's fix B; 137 changed lines, approve; accepted residuals: absolute HOME, PATH, LD_PRELOAD (caller must set deliberately); `bun run ci` on main: 387 pass; tsc clean |
| 0026-t4 | Deduplicate repeat asks (E) + review follow-ups from PRs #29, #31 | [#32](https://github.com/pepperhorn/mybuddy/pull/32) | 2026-12-05 (0c941ea) | 2 review rounds (r1: lead's AC2 wording blocked first alerts → "don't alert again"); Shaun requested it (§5a); 204 changed lines, approve; `bun run ci` on main: 382 pass; tsc clean |
| 0026-t2 | `buddy verify` (B) | [#30](https://github.com/pepperhorn/mybuddy/pull/30) | 2026-12-05 (2941282) | 2 review rounds (r1: caller's .env/bunfig.toml could forge a result → bin/buddy-verify wrapper); Shaun requested it (§5a); 298 changed lines, approve; `bun run ci` on main: 375 pass; tsc clean; env hardening follow-up is 0026-t6 |
| 0026-t3 | ph-orch merges go to the lead (C) | [#31](https://github.com/pepperhorn/mybuddy/pull/31) | 2026-12-05 (8f64c4f) | 1 review round; Shaun requested it (§5a explicit request); 299 changed lines, approve; also makes proven answers and non-ph-orch merges verifiable; dry run still blocks the ph-orch relay (asked Shaun); `bun run ci` on main: 348 pass; tsc clean |
| 0026-t1 | Relays state Shaun's decision; owner-only alerts (A, D) | [#29](https://github.com/pepperhorn/mybuddy/pull/29) | 2026-12-05 (8a9a11e) | 1 review round; Shaun requested it (§5a explicit request); 287 changed lines, approve; `bun run ci` on main: 338 pass; tsc clean |
| 0024 | [quick] The test setup fails loudly when a test file would miss its protections (S33) | [#28](https://github.com/pepperhorn/mybuddy/pull/28) | 2026-11-25 (0442232) | 2 review rounds; self-started under §5a (low, two-way); 99 changed lines, tests only, approve; `bun run ci` on main: 335 pass; tsc clean |
| 0025 | [quick] The sweep closes a question alert as answered only when its request is no longer pending (S24) | [#27](https://github.com/pepperhorn/mybuddy/pull/27) | 2026-11-25 (8ab9e09) | 1 review round; self-started under §5a (med, two-way); approve; `bun run ci` on main: 330 pass; tsc clean |
| 0023 | [quick] Tests can never write to the real state folder (S32) | [#26](https://github.com/pepperhorn/mybuddy/pull/26) | 2026-11-25 (d54e854) | 1 review round; self-started under §5a (low, two-way); 144 changed lines, tests only, approve; `bun run ci` on main: 325 pass; tsc clean |
| 0020 | [quick] Tests stop timing out when the machine is busy (S30) | [#25](https://github.com/pepperhorn/mybuddy/pull/25) | 2026-11-25 (53a7632) | 1 review round; self-started under §5a (low, two-way); 114 changed lines, tests only, approve; `bun run ci` on main: 324 pass; tsc clean |
| 0021 | [quick] A tap with a wrong code is told it was ignored, not "already handled" (S29) | [#24](https://github.com/pepperhorn/mybuddy/pull/24) | 2026-11-25 (1ae62d5) | 1 review round; self-started under §5a (low, two-way); 61 changed lines, approve; `bun run ci` on main failed twice on 5 s timeouts under load (1 then 12 tests; the 0020 implementer was load-testing), the failing files pass alone (12/12 and 66/66); a clean full run on main is still owed after 0020 |
| 0022 | [quick] `bun run ci --report` checks the remote itself and says how many tests failed (S28) | [#23](https://github.com/pepperhorn/mybuddy/pull/23) | 2026-11-25 (654e276) | 1 review round; self-started under §5a (low, two-way); 86 changed lines, approve; local-ci green on the reviewed head after a re-run (first run timed out under load); `bun run ci` on main: 324 pass; tsc clean |
| 0019 | [quick] Closing an alert records it before editing Telegram (S25) | [#22](https://github.com/pepperhorn/mybuddy/pull/22) | 2026-11-25 (afd2ba6) | 1 review round; self-started under §5a (low, two-way); approve; `bun run ci` on main: 320 pass, tsc clean |
| 0018 | [quick] A tap that needs an answer in words gets an accurate receipt (S20) | [#21](https://github.com/pepperhorn/mybuddy/pull/21) | 2026-11-25 (21fc0e4) | 1 review round; self-started under §5a (low, two-way); 64 changed lines, approve; `bun run ci` on main: 315 pass, tsc clean |
| 0017 | [quick] A damaged urgent-dedupe record no longer stops the state file loading (S27) | [#20](https://github.com/pepperhorn/mybuddy/pull/20) | 2026-11-25 (f6ed2b0) | 1 review round; self-started under §5a (low, two-way); 74 changed lines, approve; `bun run ci` on main: 313 pass, tsc clean |
| 0014 | [quick] Local CI: one command runs the checks, keeps the log, and reports to the PR (S26) | [#19](https://github.com/pepperhorn/mybuddy/pull/19) | 2026-11-25 (a1aa14e) | 1 review round; Shaun approved the merge; `bun run ci` on main: 309 pass, tsc clean |
| 0016 | [quick] Repeated urgent text alerts are sent once an hour, not every sweep (S15) | [#18](https://github.com/pepperhorn/mybuddy/pull/18) | 2026-11-25 (46a32cb) | 1 review round; merged under §5a (180 changed lines, approve; Shaun accepted S15); verify passes on main (301 tests) |
| 0015 | [quick] Reconcile markers: the prompt names the separator and the parser accepts spaces (S16) | [#17](https://github.com/pepperhorn/mybuddy/pull/17) | 2026-11-25 (e685515) | 1 review round; merged under §5a (66 changed lines, approve; Shaun accepted S16); verify passes on main (292 tests) |
| 0013 | [quick] The digest lists alerts the sweep closed, and snoozed alerts can be closed (S22, S23) | [#16](https://github.com/pepperhorn/mybuddy/pull/16) | 2026-11-25 (4007b2b) | 1 review round; merged under §5a (241 changed lines, approve; Shaun pre-approved the follow-up); verify on main: 1 of 287 failed on the first run, then 10 clean runs in a row (flaky test, not identified; S26) |
| 0012 | Telegram alerts are updated when the owner handles them in T3 | [#15](https://github.com/pepperhorn/mybuddy/pull/15) | 2026-11-25 (2091369) | 1 review round; Shaun approved the merge (617 changed lines) with a digest-listing follow-up (0013); verify passes on main (285 tests) |
| 0011 | [quick] A button tap gets a visible 👍 receipt | [#14](https://github.com/pepperhorn/mybuddy/pull/14) | 2026-11-25 (5d20cc3) | 1 review round; merged without asking under §5a (126 changed lines, approve, Shaun requested it; adds a receipt message after a tap, proof unchanged); verify passes on main (273 tests) |
| 0010 | One-tap Approve / Decline buttons on Telegram alerts (replaces reactions) | [#13](https://github.com/pepperhorn/mybuddy/pull/13) | 2026-11-25 (b041ece) | 2 implementer rounds (reactions dropped for buttons), 1 review round; Shaun approved merge and go-live; verify passes on main (273 tests); webhook re-registered for message + callback_query, inbound task filters cleared |
| 0009 | [quick] Thumbs-up and thumbs-down emoji count as yes and no in Telegram replies | [#12](https://github.com/pepperhorn/mybuddy/pull/12) | 2026-11-24 (579074e) | 1 review round; merged without asking under §5a (99 changed lines, approve, Shaun requested it; adds two emoji to the yes/no words, proof rules unchanged); verify passes on main (261 tests) |
| 0008 | [quick] README describes the new Telegram reply behaviour | [#11](https://github.com/pepperhorn/mybuddy/pull/11) | 2026-11-24 (7811e53) | 1 review round; merged without asking under §5a (36 changed lines, approve, README only); verify passes on main (258 tests) |
| 0007 | [quick] Telegram replies: clearer wording, Y on an attention alert sends its recommendation (S18) | [#10](https://github.com/pepperhorn/mybuddy/pull/10) | 2026-11-24 (c8d08b3) | 1 review round; Shaun approved the merge (198 changed lines, owner-authenticated reply path); verify passes on main (258 tests); README wording follow-up is 0008 |
| 0006 | [quick] Exit status survives the secrets wrapper | [#9](https://github.com/pepperhorn/mybuddy/pull/9) | 2026-11-24 (d67fb7c) | 2 review rounds; Shaun approved the merge (178 changed lines, changes CLI output); verify passes on main (251 tests) |
| 0005 | [quick] Sweep prompt lists the values `buddy log` accepts | [#8](https://github.com/pepperhorn/mybuddy/pull/8) | 2026-11-24 (8649955) | 1 review round; merged without asking under §5a (93 changed lines, approve, prompts and tests only); verify passes on main (248 tests) |
| 0004 | [quick] Task prompt wording and main-checkout check (S13, S14) | [#7](https://github.com/pepperhorn/mybuddy/pull/7) | 2026-11-24 (18f1e69) | 2 review rounds; merged without asking under §5a (99 changed lines, approve, prompts and README only); verify passes on main (247 tests) |
| 0003 | [quick] Sweep and status cover top-level threads only | [#6](https://github.com/pepperhorn/mybuddy/pull/6) | 2026-11-24 (931ae4b) | 1 review round; Shaun approved the merge (over the 100-line limit); verify passes on main (245 tests) |
| 0002 | [quick] Threads are never skipped at position edge cases (S10, S11) | [#5](https://github.com/pepperhorn/mybuddy/pull/5) | 2026-11-24 (9fad048) | 2 review rounds; Shaun approved the merge (over the 100-line limit); verify passes on main (244 tests) |
| 0001-t4 | Supervisor inbound, prompts, setup, runbook | [#4](https://github.com/pepperhorn/mybuddy/pull/4) | 2026-11-22 (c173081) | 3 review rounds; includes S6, S7, S8; verify passes on main (234 tests). Go-live setup not done: needs Shaun |
| 0001-t3 | Supervisor gates and reconciliation | [#2](https://github.com/pepperhorn/mybuddy/pull/2) | 2026-11-22 (ab2d7e5) | 5 review rounds; branch deletion removed from scope; verify passes on main (172 tests) |
| 0001-t2 | Supervisor Telegram: send, alerts, parsing | [#3](https://github.com/pepperhorn/mybuddy/pull/3) | 2026-11-22 (5fa4ee7) | 3 review rounds; verify passes on main (56 tests) |
| 0001-t1 | Supervisor core: policy, state, audit, CLI | [#1](https://github.com/pepperhorn/mybuddy/pull/1) | 2026-11-22 (fa19e7a) | 2 review rounds; verify passes on main (22 tests) |

## Suggestions

> Lead-curated ideas: next steps, improvements, code efficiencies, stack changes, risks. Each needs evidence (file:line, a measurement, or a link). Risk and Way follow AGENTS.md §5a ("Weigh every suggestion"). Status: `new` · `needs Shaun` · `accepted → NNNN` · `declined: <why>` · `done`. Keep declined rows so they aren't suggested again. A PR mentioned here isn't tracked: only the PR column of Active or Done rows counts.

| S | Kind | Suggestion | Evidence | Effort (S/M/L) | Value | Source | Risk | Way | Status |
|---|---|---|---|---|---|---|---|---|---|
| S36 | test | Cover request-id dedupe during quiet hours, and add a one-line comment on the request-id match in notify.ts | review of PR #32 (pullrequestreview-6200655229) | S | low | reviewer | low | two-way | new |
| S37 | improvement | Read the verifier's home folder from passwd (getent) instead of HOME, closing the absolute-HOME residual; make the relative-HOME test plant a forged log | review of PR #33 r2 (pullrequestreview-6200682730) | S | low | reviewer | high | two-way | done (0030 merged) |
| S38 | wording | Start the kit sentence at template/AGENTS.md:104 with "For that merge only, it lifts …" so scope survives reordering | review of ph-orch#14 r2 (pullrequestreview-6201350436) | S | low | reviewer | low | two-way | new |
| S39 | fix | Raw node:util flag errors from `gate`/`reconcile` can still stop a sweep; route them through the same usage-error handling as PR #35 | review of PR #35 (non-blocking note) | S | low | reviewer | low | two-way | done (0028 merged) |
| S40 | wording | The green-lights note should also say free-text Telegram approvals aren't counted, so a low number doesn't look complete | review of PR #36 (pullrequestreview-6552208384) | S | low | reviewer | low | two-way | done (0029 merged) |
| S41 | cleanup | The digest.ts comment says there is always room for dry-run decisions after 20 closures; that's false at full row width (same on main before #36) | review of PR #36 (pullrequestreview-6552208384); src/commands/digest.ts | S | low | reviewer | low | two-way | done (0029 merged) |
| S42 | fix | `buddy log` parses its own flags and throws unprefixed errors (src/commands/log.ts:15-20); the sweep runs it (prompts/sweep.md:234), so a bad call still stops a sweep | review of PR #39 (pullrequestreview-6554885712) | S | low | reviewer | low | two-way | done (0031 merged) |
| S43 | docs | README.md:53 says buddy-verify reads `$HOME`; since #38 it uses the passwd home | review of PR #38 (pullrequestreview-6554898543) | S | low | reviewer | low | two-way | done (0031 merged) |
| S44 | test | Digest length test with 20 full-width closure rows and the longest close label; only ~50 chars spare (4,046/4,096) | review of PR #37 (pullrequestreview-6554882134) | S | low | reviewer | low | two-way | done (0031 merged) |
| S45 | test | No digest test covers the loop that drops rows to fit the `…and N more` line (src/commands/digest.ts:91); disabling it leaves all digest tests green (predates #40) | review of PR #40 (pullrequestreview-6554998875) | S | low | reviewer | low | two-way | new |
| S35 | cleanup | The ph-orch human merge path reads the PR twice with no comment saying why; comment or remove the second read | review of PR #31 (pullrequestreview-6200562713, item 2); src/commands/gate.ts | S | low | reviewer | low | two-way | new |
| S19 | risk | Inbound resolves an alert before the thread send is confirmed, so a failed send cannot be retried with `y` (deny path has the same gap) | PR #10 review r1 (pullrequestreview-6034091749); src/commands/inbound.ts | S | medium | reviewer | high | two-way | needs Shaun |
| S20 | fix | A button tap that ends with "answer in words" gets the receipt "#id was already handled" although the alert stays open | src/commands/inbound.ts:66-69; review of PR #14 (pullrequestreview-6048190087) | S | low | reviewer | low | two-way | done (PR #21) |
| S21 | fix | A button tap on a snoozed alert answers "Already handled" and does nothing, while a typed `y` reply to the same message still acts | review of PR #13 | S | low | reviewer | high | two-way | needs Shaun |
| S22 | risk | List closed alerts in the digest so a wrongly closed one is caught; `handled` cannot be verified by the CLI and closes every open alert on the thread | review of PR #15 (pullrequestreview-6054123112) | S | high | reviewer | — | — | done (PR #16) |
| S23 | fix | Snoozed alerts cannot be closed, so one handled in T3 still reminds when the snooze ends | src/commands/alert.ts:97, src/commands/state.ts:17; review of PR #15 | S | med | reviewer | — | — | done (PR #16) |
| S24 | improvement | Check `answered` against the pending requests; close a deleted thread's merge alert from GitHub alone; rename `telegramClosureText` (it is a flag) | prompts/sweep.md:211; review of PR #15 | S | low | reviewer | med | two-way | done (PR #27) |
| S25 | fix | `buddy alert close` writes its audit entry after the Telegram edit; a crash during the edit leaves a closed alert that never reaches the digest | review of PR #16 (pullrequestreview-6054577608) | S | low | reviewer | low | two-way | done (PR #22) |
| S26 | risk | An intermittent test failure: 1 of 287 failed once on main at 4007b2b (run took 15 s under load), then 10 clean runs; the failing test name was not captured. Likely timing-sensitive. Capture it with a repeat run under load, or add CI that keeps the log | this session, 2026-11-25 | S | med | lead | — | — | done (PR #19); cause found, see S30 |
| S27 | fix | A malformed urgent-dedupe record makes the whole state file fail to load, which stops the gates; drop a bad record on load instead. Also include the running repeat count in the "suppressed" output | src/core/state.ts:50; review of PR #18 (pullrequestreview-6055003629) | S | med | reviewer | low | two-way | done (PR #20) |
| S28 | fix | `bun run ci --report` can wrongly refuse when the branch containing HEAD has not been fetched locally; a failed run's status could include the fail count | review of PR #19 (pullrequestreview-6055082940) | S | low | reviewer | low | two-way | done (PR #23) |
| S29 | fix | A button tap with a forged or wrong code gets the receipt "#id was already handled" although the alert is still open; say it was ignored instead (pre-existing, pinned by a test) | review of PR #21 (pullrequestreview-6055374076) | S | low | reviewer | low | two-way | done (PR #24) |
| S30 | fix | The intermittent test failures are 5 s timeouts under machine load: with load average about 35 the reviewer saw 2 telegram-suite tests and 1 gate test time out, each passing alone in about 1 s. Raise the per-test timeout for the slow suites or cut what makes them slow | review of PR #22 (pullrequestreview-6055444872) | S | med | reviewer | low | two-way | done (PR #25) |
| S31 | improvement | Type the new `closureAuditId` alert field in `src/core/types.ts` and `state.ts`; keep the edit-result audit entry's closure id out of the readable `saw` field | review of PR #22 | S | low | reviewer | low | two-way | new |
| S32 | risk | A timed-out test keeps running after cleanup; with `MYBUDDY_STATE_DIR` unset its writes go to the live state folder, and they can also corrupt the next test's folder | review of PR #25 (pullrequestreview-6055969426); live folder checked clean 2026-11-25 | S | high | reviewer | low | two-way | done (PR #26) |
| S33 | improvement | `tests/setup.ts` rewrites test files as they load to apply the 30 s timeout (Bun 1.4.4 ignores `[test] timeout`); covers only `.ts` files and may break on a Bun upgrade; a test file whose `bun:test` import is written differently silently misses the state-folder protection, so the plugin should throw in that case (review of PR #26). Revisit when Bun honours the setting | tests/setup.ts:7; review of PR #25 | S | low | reviewer | low | two-way | done (PR #28) |
| S34 | improvement | The test wrapper only handles `test` and `test.each`; `test.only`, `test.if`, `test.skip` and similar throw `ERR_INVALID_THIS`, so they cannot be used while debugging | tests/setup.ts; reviews of PR #28 (pullrequestreview-6056493257) | S | low | reviewer | low | two-way | new |
| S18 | improvement | Decide how a plain Telegram `Y`/`N` (not a reply to an alert) is handled, and what `Y` does on an attention alert that has a recommendation; today both do nothing useful | Trial sweep 3, 2026-11-24: audit entries inbound.unknown ×2 and inbound.yes "no proposed action"; the sweep thread has asked Shaun both questions | M | high | lead | — | — | accepted → 0007 |
| S16 | risk | `prompts/sweep.md` does not say `--markers` ids are comma-separated; a space-separated list reads as one unknown marker and pauses the supervisor | PR #8 review r1 (pullrequestreview-6033857801); prompts/sweep.md:91, src/gate/reconcile.ts:9 | S | high | reviewer | — | — | done (PR #17) |
| S17 | improvement | Tests should tie the `--kind` and `--action` lists in the prompts to the code in both directions | PR #8 review r1; tests/inbound/prompts.test.ts | S | low | reviewer | low | two-way | new |
| S15 | risk | `buddy notify --text` skips dedup, so a failure that repeats every sweep sends an urgent alert every 10 minutes; add a fingerprint or rate limit for repeated urgent text alerts | PR #7 review r1 (pullrequestreview-6033760299); src/commands/notify.ts:187 | S | medium | reviewer | — | — | done (PR #18) |
| S13 | improvement | README inbound task prompt says "read" prompts/inbound.md but not "follow"; add it, and restore "restrict access to the task" beside the optional header filter | PR #6 review r1 (pullrequestreview-6032324729); README.md setup step 3 | S | low | reviewer | — | — | done (PR #7) |
| S14 | risk | Both task prompts should check they run from the main checkout before doing anything | PR #6 review r1; prompts/sweep.md, prompts/inbound.md | S | medium | reviewer | — | — | done (PR #7) |
| S10 | risk | Sweep prompt has no rule for a thread whose latest position is missing or lower than `lastPosition`; such a thread is silently ignored. Alert instead | PR #4 review r3 (pullrequestreview-6009991899); prompts/sweep.md | S | high | reviewer | — | — | done (PR #5) |
| S11 | risk | A new thread row starts at `lastPosition: 0`, which reads as a checkpoint; after an interrupted first sweep the first item can be missed. Use "no checkpoint" for new threads | PR #4 review r3; src/core/types.ts, src/commands/state.ts | S | medium | reviewer | — | — | done (PR #5) |
| S12 | risk | `reconcile --skip-to` drops valid markers in the skipped range from the seen list and accepts an unknown thread or a position past the thread's end | PR #4 review r3; src/commands/reconcile.ts | S | low | reviewer | high | two-way | needs Shaun |
| S9 | risk | Sync the state directory when `audit.jsonl` is first created so a crash cannot lose the new file's directory entry | PR #2 review r3; src/core/audit.ts:32 | S | low | reviewer | low | two-way | new |
| S8 | improvement | Alert-id prefix should need `#` for the 3-character form; today `add /tmp/foo …` in a reply is read as alert id `add` and dropped as unknown instead of relayed | PR #3 review r3 (pullrequestreview-6009716961); src/telegram/parse.ts:37 | S | medium | reviewer | — | — | done (PR #4) |
| S6 | risk | `buddy state resume`, `dryrun off` and `human-spoke` can be run by any agent; restrict them to the authenticated owner path (inbound) | PR #2 review r1; src/commands/state.ts:10,17,36 | M | high | reviewer | — | — | done (PR #4) |
| S7 | risk | Reconcile should match markers to successful action entries for that thread, not mere existence of an audit id | PR #2 review r1; src/gate/reconcile.ts:12, src/commands/log.ts:40 | S | medium | reviewer | — | — | done (PR #4) |
| S4 | risk | Remove `repo` from the policy defaults schema; it has no meaning there | PR #1 review r2 (pullrequestreview-6009264145) | S | low | reviewer | low | two-way | new |
| S5 | risk | Repo-binding check should read the resolved policy, so a project inheriting `merge_deploys_prod: true` from defaults must still name a repo | PR #1 review r2 | S | medium | reviewer | high | two-way | needs Shaun |
| S1 | improvement | Prune resolved alerts from state so it does not grow without bound | PR #1 review r1 (pullrequestreview-6009255260); alerts kept forever with ids reserved | S | low | reviewer | med | one-way | needs Shaun |
| S2 | improvement | Add `buddy state dryrun clear` to remove the override and fall back to policy | PR #1 review r1 | S | low | reviewer | high | two-way | needs Shaun |
| S3 | improvement | Clearer validation errors for malformed audit lines | PR #1 review r1 | S | low | reviewer | low | two-way | new |

Last health scan: never

## Cleanup

> Real but rare findings that reviews deferred, one row each. ID: `<PR>/<finding>`, e.g. `42/R1a-2`. Deferred: how many cleanup runs didn't reach it. Status: `open` · `fixed` · `no longer applies` · `accepted risk`. See `LEAD.md`, Ledger rules.

| ID | Module | Finding | Evidence | PR | Date | Deferred | Status |
|---|---|---|---|---|---|---|---|

## Log
<!-- One line per status change, newest first: YYYY-MM-DD NNNN old→new — note -->
2026-12-31 0036 —→proposed — the owner chose MIT for both repos in the ph-orch thread ("yes to all" to a list with "Use the MIT license for both repos?"). LICENSE: "Copyright (c) 2026 PepperHorn", standard MIT text, one README line that links it. Not in PR 41, whose review is for its current head. Can run beside 0035: no shared files
2026-12-31 0033 — extra review route set to claudeAgent_alibaba / deepseek-v4-pro-0813 (vendor deepseek), on the owner's words in the ph-orch thread: 'Use alibaba cloud for 3rd party review'. The last round of the spec and plan gets it as a second seat. If the account fails, tell the owner and don't switch
2026-12-31 0033 — spec r3 and plan r1: REVISE at 7c60909, spec blockers S1-S3, plan blockers P1-P3, all accepted, by thread:delegated-task:command%3Amcp%3A4a1587b4-3ba1-4381-8fec-4f2cad586207%3Adelegate-task%3A0033-specreview-r3, gpt-6.3-astra, openai. Fixed at 002463f (spec blob 2b60221, plan blob 32b4544), now 5 tasks. Three rounds without approval, so the owner decides before a last round
2026-12-31 0032 in-review→ready — gate human at 874651236471b8050187e868abdbfda19c0a06a0, would be human: stage-shadow, deploys-unknown
2026-12-31 0032 — review: round=2 seat=a coverage=delta, thread thread:delegated-task:command%3Amcp%3A4a1587b4-3ba1-4381-8fec-4f2cad586207%3Adelegate-task%3A0032-review-r2-a, anthropic, sha=874651236471b8050187e868abdbfda19c0a06a0, https://github.com/pepperhorn/mybuddy/pull/41#pullrequestreview-6567112200
2026-12-31 0032 changes-requested→in-review — fix r1 done at 874651236471b8050187e868abdbfda19c0a06a0, 425 tests, local-ci pass; review r2 seat a (delta): thread thread:delegated-task:command%3Amcp%3A4a1587b4-3ba1-4381-8fec-4f2cad586207%3Adelegate-task%3A0032-review-r2-a, claude-opus-5-6, anthropic
2026-12-31 0033 — kit contract for the merge field agreed with the ph-orch lead (docs/handoffs/0033-notes.md). After T1 merges: send that thread the merged commit and a sample output
2026-12-31 0033 — correction: the r3 review is thread thread:delegated-task:command%3Amcp%3A4a1587b4-3ba1-4381-8fec-4f2cad586207%3Adelegate-task%3A0033-specreview-r3 (the r3 thread ID in the previous line is wrong)
2026-12-31 0033 — spec review r2: REVISE at fceacdd, 3 blockers, by thread thread:delegated-task:command%3Amcp%3A6036f174-3d5f-4892-b182-9befd6d0f3fc%3Adelegate-task%3A0033-specreview-r2, gpt-6.3-astra, openai. Revised at 7c60909 (spec blob 94da0d8) with a first plan (blob bb68eac); r3 of the spec and r1 of the plan: thread thread:delegated-task:command%3Amcp%3A6036f174-3d5f-4892-b182-9befd6d0f3fc%3Adelegate-task%3A0033-specreview-r3, gpt-6.3-astra, openai, single-seat. Kit gap (repo not compared in orch-gate) reported to the ph-orch thread
2026-12-31 0035 — spec and plan review r2: APPROVED at fceacdd (spec blob 05ea18f, plan blob a7c73ae), thread thread:delegated-task:command%3Amcp%3A6036f174-3d5f-4892-b182-9befd6d0f3fc%3Adelegate-task%3A0035-specreview-r2, gpt-6.3-astra, openai, single-seat. Its 2 cleanups applied at d0c2a15: no change to behaviour. Once approved it still waits for 0032
2026-12-31 0035 — spec and plan review r1: REVISE at c7154a7, 5 blockers, all accepted: the fallback now covers only plain notify --text. Revised at fceacdd (spec blob 05ea18f, plan blob a7c73ae); r2: thread thread:delegated-task:command%3Amcp%3A6036f174-3d5f-4892-b182-9befd6d0f3fc%3Adelegate-task%3A0035-specreview-r2, gpt-6.3-astra, openai. Next: the owner's approval
2026-12-31 0033 — spec review r1: REVISE at 92c976c, 10 blockers, all accepted, by thread thread:delegated-task:command%3Amcp%3A6036f174-3d5f-4892-b182-9befd6d0f3fc%3Adelegate-task%3A0033-specreview-r1, gpt-6.3-astra, openai. Spec rewritten at fceacdd (blob 7602fd0); r2: thread thread:delegated-task:command%3Amcp%3A6036f174-3d5f-4892-b182-9befd6d0f3fc%3Adelegate-task%3A0033-specreview-r2, gpt-6.3-astra, openai
2026-12-31 0032 in-review→changes-requested — review r1: 2 blockers (R1a-1, R1a-2), 2 cleanups; fix round sent to the implementer thread thread:delegated-task:command%3Amcp%3A6036f174-3d5f-4892-b182-9befd6d0f3fc%3Adelegate-task%3A0032-impl-r1, openai
2026-12-31 0032 — review: round=1 seat=a coverage=full, thread thread:delegated-task:command%3Amcp%3A6036f174-3d5f-4892-b182-9befd6d0f3fc%3Adelegate-task%3A0032-review-r1-a, anthropic, sha=69b3ef882db03ce57fc3a2f1842dd03e0acd811b, https://github.com/pepperhorn/mybuddy/pull/41#pullrequestreview-6567036084
2026-12-31 0032 dispatched→in-review — impl r1 done: PR 41 at 69b3ef882db03ce57fc3a2f1842dd03e0acd811b, 425 tests, local-ci pass; worktree ~/.t3/worktrees/mybuddy/t3-7464c066-e484ef0f68bc257b, starting branch t3/0032-readme-for-newcomers; size 144, 1 review; tier standard; review r1 seat a: thread thread:delegated-task:command%3Amcp%3A6036f174-3d5f-4892-b182-9befd6d0f3fc%3Adelegate-task%3A0032-review-r1-a, claude-opus-5-6, anthropic
2026-12-31 0033 — for spec r2: merge alerts also cover threads in ignored projects, so orch-ledger's silence never hides a wait; the ph-orch lead confirmed the kit stays as it is
2026-12-31 0035 — spec and plan review r1: node:delegated-task:command%3Amcp%3A6036f174-3d5f-4892-b182-9befd6d0f3fc%3Adelegate-task%3A0035-specreview-r1, thread thread:delegated-task:command%3Amcp%3A6036f174-3d5f-4892-b182-9befd6d0f3fc%3Adelegate-task%3A0035-specreview-r1, gpt-6.3-astra, openai, single-seat (no third vendor route set); commit c7154a7, spec blob da9feec, plan blob e184596. Next: the owner's approval
2026-12-31 0035 —→proposed — cause: the token is read from the environment only (src/telegram/client.ts:42), which the sweep fills through `inf run`; `orch-ledger` calls `./bin/buddy notify` from a plain shell, so every such send fails. Checked: `inf run` with Mybuddy's folder supplies the token in about 3 s. High risk under AGENTS.md (secrets), so the owner decides first
2026-12-31 0033 — spec review r1: node:delegated-task:command%3Amcp%3A6036f174-3d5f-4892-b182-9befd6d0f3fc%3Adelegate-task%3A0033-specreview-r1, thread thread:delegated-task:command%3Amcp%3A6036f174-3d5f-4892-b182-9befd6d0f3fc%3Adelegate-task%3A0033-specreview-r1, gpt-6.3-astra, openai; commit 92c976c, spec blob e268a89
2026-12-31 0034 —→proposed — approved by the owner in kit-v14.md §F; tightens only, but every finished PR in those repos will then alert the owner instead of going to the dry-run digest
2026-12-31 0033 —→proposed — requested by the owner in the ph-orch lead's thread; draft spec written, a different-vendor review is required (approval path, concurrency)
2026-12-31 0032 — node:delegated-task:command%3Amcp%3A6036f174-3d5f-4892-b182-9befd6d0f3fc%3Adelegate-task%3A0032-impl-r1, thread thread:delegated-task:command%3Amcp%3A6036f174-3d5f-4892-b182-9befd6d0f3fc%3Adelegate-task%3A0032-impl-r1, gpt-6.2-sol, openai; worktree unknown until it returns
2026-12-31 0032 —→dispatched — the owner asked for an up-to-date README now that the repo is public (read in the ph-orch lead's thread)
2026-12-30 0031 in-review→merged→closed — approve; squash-merged #40 at b3293f8 (head d30b014); `bun run ci` on main: 425 pass
2026-12-30 0031 dispatched→in-review — PR #40 head d30b014, local-ci 425 pass; review r1 claude-opus-5-6 high (0031-review-r1)
2026-12-30 0031 proposed→dispatched — self-started under Mybuddy rules (low, two-way): S42, S43, S44 from the 0028–0030 reviews; codex gpt-6.2-sol high (0031-impl-r1)
2026-12-30 0030 in-review→merged→closed — approve; squash-merged #38 at 386144b (head 99b7a76); `bun run ci` on main: 416 pass
2026-12-30 0028 in-review→merged→closed — approve; squash-merged #39 at 28da245 (head cf22462)
2026-12-30 0029 in-review→merged→closed — approve; squash-merged #37 at 9a2b3ff (head deb034d); `bun run ci` on main: 400 pass
2026-12-30 0028 dispatched→in-review — PR #39 head cf22462, local-ci 412 pass; review r1 claude-opus-5-6 high (0028-review-r1)
2026-12-30 0030 dispatched→in-review — PR #38 head 99b7a76, local-ci 404 pass; absolute-HOME forgery verified:true on base, false on branch; tests use a user+mount namespace; review r1 claude-opus-5-6 high (0030-review-r1)
2026-12-30 0029 dispatched→in-review — PR #37 head deb034d, local-ci 400 pass; review r1 claude-opus-5-6 high (0029-review-r1)
2026-12-30 0028, 0029, 0030 proposed→dispatched — Shaun in this thread: "Go all. 3 ok" (S39, S40, S41; S37 high risk approved); his request counts as approval to merge once green
2026-12-30 0027 in-review→merged→closed — review r1 approve; squash-merged #36 at a9d09d5 (head 96ea9e8); `bun run ci` on main: 400 pass
2026-12-30 0027 dispatched→in-review — PR #36 head 96ea9e8, +286 −7, local-ci 400 pass; review r1 to claudeAgent claude-opus-5-6 high (0027-review-r1)
2026-12-30 0027 proposed→dispatched — Shaun's own request (mobile, 2026-12-29T22:06, verified in the sweep thread): count merge green lights per day; counts as approval to merge once green. Quick lane to codex gpt-6.2-sol high, clientRequestId 0027-impl-r1
2026-12-30 [pr] #35 adopted as Done (1e06fa3, merged 2026-12-29 from the sweep thread)
2026-12-05 0026 closed — all tasks merged (t1 #29, t2 #30, t3 #31, t4 #32, t6 #33, t7 #34, t5 ph-orch#14). GBrain: decisions/mybuddy-verified-relays, gotchas/bun-cli-run-from-another-repo-loads-callers-env
2026-12-05 0026-t5 in-review→merged→closed — review r2 approve (pullrequestreview-6201350436); squash-merged ph-orch#14 at 750d8a4; kit main: 162 pass, 6 PASS
2026-12-05 0026-t5 changes-requested→in-review — fix at 5edacb6 (162 kit checks pass); review r2 delegated (0026-t5-review-r2)
2026-12-05 0026-t5 in-review→changes-requested — review r1 at 2879935 (pullrequestreview-6201309478): a verified approval must lift the merge-without-asking limits for that PR/head (review, checks and exact head still required); orch-init still says v8; use "the human" not "Shaun"; implementer resumed
2026-12-05 0026-t7 in-review→merged→closed — review r1 approve (pullrequestreview-6201305946); squash-merged PR #34 at 142f180; main: 389 pass; tsc clean; spec non-goals updated with the dry-run decision
2026-12-05 0026-t5 dispatched→in-review — ph-orch PR #14 at 2879935 (kit v9; hooks-test 161 pass, context-test 6 PASS); review delegated (0026-t5-review-r1, reads the PR via gh)
2026-12-05 0026-t7 dispatched→in-review — PR #34 at 4f0f710, local-ci 389 pass; review delegated (0026-t7-review-r1)
2026-12-05 0026-t7 proposed→dispatched — Shaun chose "Relay ok in dry run" (AskUserQuestion); quick handoff written
2026-12-05 0026-t5 blocked→dispatched — Shaun chose "New ph-orch thread"; launched top-level Codex thread in the ph-orch project on orch/mybuddy-0026-t5-verified-relays from origin/main
2026-12-05 0026-t5 planned→blocked — delegate_task refuses another project (invalid_request: local task runs in this thread's project); asking Shaun to OK a ph-orch thread
2026-12-05 0026-t6 in-review→merged→closed — review r2 approve (pullrequestreview-6200682730); squash-merged PR #33 at 7a9c3db; main: 387 pass; tsc clean
2026-12-05 0026-t6 changes-requested→in-review — fix at f79dc65 (relative HOME refused; 380 pass); review r2 delegated (0026-t6-review-r2)
2026-12-05 0026-t4 in-review→merged→closed — review r2 approve; squash-merged PR #32 at 0c941ea; main: 382 pass; tsc clean
2026-12-05 0026-t6 in-review→changes-requested — review r1 at 7d0e2de (pullrequestreview-6200653646): a relative HOME resolves from the caller's folder and forges verified:true; fix: refuse non-absolute HOME. Accepted residuals (caller must set deliberately): absolute HOME, PATH, LD_PRELOAD. Implementer resumed (0026-t6-impl-r2)
2026-12-05 0026-t4 changes-requested→in-review — fix at 56b73d2 (355 pass); review r2 delegated (0026-t4-review-r2)
2026-12-05 0026-t6 dispatched→in-review — PR #33 at 7d0e2de, 122 changed lines, local-ci 378 pass; review delegated (0026-t6-review-r1)
2026-12-05 0026-t4 in-review→changes-requested — review r1 at 7bac692 (pullrequestreview-6200624571): the new sweep rule "don't alert for a question the thread already asked" (from the lead's AC2 wording) would block the ph-orch merge alert and every first alert; clarified to spec E "don't alert again"; implementer resumed (0026-t4-impl-r2)
2026-12-05 0026-t4 dispatched→in-review — PR #32 at 7bac692, 185 changed lines, local-ci 355 pass; review delegated (0026-t4-review-r1)
2026-12-05 0026-t6 proposed→dispatched — quick hardening from PR #30 review r2 (pullrequestreview-6200601523), part of Shaun's fix B; t5 now waits on it
2026-12-05 0026-t2 in-review→merged→closed — review r2 approve; squash-merged PR #30 at 2941282; main: 375 pass; tsc clean
2026-12-05 0026-t2 changes-requested→in-review — fix at 3811e8b (bin/buddy-verify wrapper, --no-env-file; 365 pass); review r2 delegated (0026-t2-review-r2)
2026-12-05 0026-t4 dispatched — delegated to codex/gpt-6.2-sol high (0026-t4-impl-r1)
2026-12-05 0026-t4 planned→dispatched — handoff written; includes PR #31 review items 1, 3 and PR #29 item 3
2026-12-05 0026-t3 in-review→merged→closed — review r1 approve (pullrequestreview-6200562713); squash-merged PR #31 at 8f64c4f; main: 348 pass; tsc clean
2026-12-05 0026-t3 dispatched→in-review — PR #31 at 53a484e, 299 changed lines, local-ci 348 pass; dry run blocks ph-orch merge relays (per handoff AC7); review delegated (0026-t3-review-r1)
2026-12-05 0026-t2 in-review→changes-requested — review r1 at 195ae91 (pullrequestreview-6200527086): run from another repo, Bun loads that repo's .env and bunfig.toml, so a planted .env forged verified:true; implementer resumed for a bin/buddy-verify wrapper with --no-env-file (0026-t2-impl-r2)
2026-12-05 0026-t2 dispatched→in-review — PR #30 at 195ae91, 217 changed lines, local-ci 357 pass; review delegated (0026-t2-review-r1). Gap found: gate answer and direct-merge entries lack ownerProven, so they can't verify; added to t3's scope (steered)
2026-12-05 0026-t2, 0026-t3 planned→dispatched — delegated to codex/gpt-6.2-sol high (0026-t2-impl-r1, 0026-t3-impl-r1); — handoffs written; t3 also takes PR #29 review suggestions 1–2
2026-12-05 0026-t1 in-review→merged→closed — review r1 approve (pullrequestreview-6200467550), no blocking findings; squash-merged PR #29 at 8a9a11e; main: 338 pass; tsc clean
2026-12-05 0026-t1 dispatched→in-review — PR #29 at ab4568a, 287 changed lines, local-ci 338 pass; review delegated to claudeAgent/claude-opus-5-5 (0026-t1-review-r1)
2026-12-05 0026-t1 dispatched→blocked→dispatched — implementer blocked on owning relay assertions in tests/inbound/inbound.test.ts; lead granted those assertions only; implementer resumed
2026-12-05 0026-t1 dispatched — delegated to codex/gpt-6.2-sol high (0026-t1-impl-r1)
2026-12-05 0026 proposed→planned — relay-trust review from the sweep thread; Shaun chose all five fixes (A–E) via AskUserQuestion there (verified in the thread); spec and plan written, 5 tasks; t1 dispatched first
2026-11-25 0024 in-review→merged→closed — review r2 approve, no blocking findings; squash-merged PR #28 at 0442232; main: 335 pass; tsc clean
2026-11-25 0024 changes-requested→in-review — fix pushed at 2aa4835, local-ci passed (330 tests); review r2 delegated (0024-review-r2)
2026-11-25 0024 in-review→changes-requested — review r1 at 7870a62: the setup prepends two lines to each test file, so failing assertions report a line number two too high; implementer resumed (0024-impl-r2)
2026-11-25 0025 in-review→merged→closed — review r1 approve, no blocking findings; squash-merged PR #27 at 8ab9e09; main: 330 pass; tsc clean
2026-11-25 0024 dispatched→in-review — PR #28 at 7870a62, local-ci passed (329 tests); review delegated (0024-review-r1)
2026-11-25 0024 draft PR #28 opened by the implementer; still waiting on its final message
2026-11-25 0025 dispatched→in-review — PR #27 at 4f00b26, local-ci passed (330 tests); review delegated (0025-review-r1)
2026-11-25 0024, 0025 proposed→dispatched — self-started under §5a (S33 low, S24 med; both two-way); disjoint files
2026-11-25 S19 re-rated med→high (it changes when inbound resolves an alert, which is part of the owner approval path); needs Shaun
2026-11-25 0023 in-review→merged→closed — review r1 approve, no blocking findings; squash-merged PR #26 at d54e854; main: 325 pass; tsc clean
2026-11-25 0023 dispatched→in-review — PR #26 at e59f5c9, local-ci passed (325 tests); review delegated (0023-review-r1)
2026-11-25 0023 proposed→dispatched — self-started under §5a (S32: low risk, two-way, tests only; protects the live state folder)
2026-11-25 clean full CI run on main after 0020: 324 pass, tsc clean (the run owed since the 0021 merge)
2026-11-25 0020 in-review→merged→closed — review r1 approve, no blocking findings; squash-merged PR #25 at 53a7632; main: 324 pass; tsc clean
2026-11-25 0020 dispatched→in-review — PR #25 at 02f02a9, local-ci passed (320 tests), 10 loaded runs passed per the implementer; review delegated (0020-review-r1)
2026-11-25 0020 draft PR #25 opened by the implementer; still waiting on its final message
2026-11-25 0021 in-review→merged→closed — review r1 approve at 2c20d0d (pullrequestreview-6055713376), no blocking findings, local-ci green on the reviewed head; squash-merged PR #24 at 1ae62d5; main CI: two runs failed on 5 s timeouts under load (logs kept), failing files pass alone; clean full run owed after 0020
2026-11-25 0021 dispatched→in-review — PR #24 at 2c20d0d, local-ci passed (320 tests); lead answered one implementer question (generic receipt kept for unrecognised messages); review delegated (0021-review-r1)
2026-11-25 0022 in-review→merged→closed — review r1 approve, no blocking findings; squash-merged PR #23 at 654e276; main: 324 pass; tsc clean
2026-11-25 0021 draft PR #24 opened by the implementer; still waiting on its final message
2026-11-25 0022 dispatched→in-review — PR #23 at ab36e77; its local-ci status is failure: six existing tests timed out under load (318 passed, tsc clean), the problem 0020 fixes; review delegated (0022-review-r1); merge needs a green local-ci on the reviewed head
2026-11-25 0020, 0021, 0022 proposed→dispatched — self-started under AGENTS.md §5a (S30, S29, S28: low risk, two-way); disjoint files
2026-11-25 S12 re-rated med→high (reconciliation is the tamper check on thread actions); needs Shaun
2026-11-25 0019 in-review→merged→closed — review r1 approve, no blocking findings; squash-merged PR #22 at afd2ba6; main: 320 pass, tsc clean
2026-11-25 0018 in-review→merged→closed — review r1 approve, no blocking findings; squash-merged PR #21 at 21fc0e4; main: 315 pass, tsc clean
2026-11-25 0017 in-review→merged→closed — review r1 approve, no blocking findings; squash-merged PR #20 at f6ed2b0; main: 313 pass, tsc clean
2026-11-25 0019 dispatched→in-review — PR #22 at d69f946, local-ci passed (314 tests); review delegated to claudeAgent/claude-opus-5-5 (0019-review-r1)
2026-11-25 0019 draft PR #22 opened by the implementer; still waiting on its final message
2026-11-25 0018 dispatched→in-review — PR #21 at 6fda14f, local-ci passed (311 tests); review delegated to claudeAgent/claude-opus-5-5 (0018-review-r1)
2026-11-25 0017 dispatched→in-review — PR #20 at aff308a, local-ci passed (313 tests); review delegated to claudeAgent/claude-opus-5-5 (0017-review-r1)
2026-11-25 0017, 0018, 0019 proposed→dispatched — self-started under AGENTS.md §5a (S27, S20, S25: all low risk, two-way); disjoint files
2026-11-25 rule added to AGENTS.md §5a: Shaun's explicit request counts as approval to merge once green, whatever the risk rating (his answer on PR #19)
2026-11-25 0014 ready→merged→closed — Shaun approved; squash-merged PR #19 at a1aa14e; `bun run ci` on main: 309 pass, tsc clean; verify command is now `bun run ci`
2026-11-25 0014 in-review→ready — review r1 approve at c60bff0 (pullrequestreview-6055082940), no blocking findings; asked Shaun to approve the merge
2026-11-25 0014 dispatched→in-review — PR #19 at c60bff0, `local-ci` status passed (295 tests); review delegated to claudeAgent/claude-opus-5-5 (0014-review-r1)
2026-11-25 0016 in-review→merged→closed — review r1 approve at 5ef2f66 (pullrequestreview-6055003629), no blocking findings; squash-merged PR #18 at 46a32cb; main: 301 tests pass, tsc clean
2026-11-25 0015 in-review→merged→closed — review r1 approve at e1b371f, no blocking findings; squash-merged PR #17 at e685515; main: 292 tests pass, tsc clean
2026-11-25 0016 dispatched→in-review — PR #18 at 5ef2f66, 296 tests pass; review delegated to claudeAgent/claude-opus-5-5 (0016-review-r1)
2026-11-25 0015 dispatched→in-review — PR #17 at e1b371f; review delegated to claudeAgent/claude-opus-5-5 (0015-review-r1)
2026-11-25 suggestions are now weighed by risk and reversibility (AGENTS.md §5a), on Shaun's instruction: low any-way and med two-way go ahead and merge when green; med one-way and all high are asked first. Open rows rated; S21, S5, S1, S2 need Shaun
2026-11-25 0014 brief revised — Shaun: "switch to local ci"; no GitHub Actions workflow; `bun run ci` with a kept log and an optional commit status; running implementer steered to the revised handoff
2026-11-25 0014, 0015, 0016 proposed→dispatched — Shaun: "Go for rest" on the three suggested next steps (S26 CI, S16 marker separator, S15 urgent de-duplication); disjoint files, dispatched in parallel
2026-11-25 0013 in-review→merged→closed — review r1 approve at 0b526ff (pullrequestreview-6054577608), no blocking findings; squash-merged PR #16 at 4007b2b; main: first run 1 fail of 287, next 10 runs all pass; tsc clean
2026-11-25 first sweep after 0012: 7 stale alerts closed (5 merged, confirmed with GitHub; 2 handled); 14 still open
2026-11-25 0013 dispatched→in-review — PR #16 at 0b526ff, 287 tests pass; review delegated to claudeAgent/claude-opus-5-5 (0013-review-r1)
2026-11-25 0013 proposed→dispatched — Shaun chose "merge, then add digest listing"; S22 and S23 accepted
2026-11-25 0012 ready→merged→closed — Shaun approved; squash-merged PR #15 at 2091369; main: 285 tests pass, tsc clean
2026-11-25 0012 in-review→ready — review r1 approve at a4d3a18 (pullrequestreview-6054123112), no blocking findings; residual risk: a misled sweep can close an alert the owner still needs (loses a notification, never approves); asked Shaun to approve the merge
2026-11-25 0012 dispatched→in-review — PR #15 at a4d3a18, 285 tests pass; review delegated to claudeAgent/claude-opus-5-5 (0012-review-r1)
2026-11-25 0012 proposed→dispatched — Shaun asked for sent alerts to be updated when he approves in T3; 20 alerts open in state; spec section added
2026-11-25 delivery check: a synthetic callback-shaped update posted to the webhook returned 202 and started an inbound run, so relay → T3 works; no real tap has reached inbound since the buttons went live
2026-11-25 0011 in-review→merged→closed — review r1 approve at dbce2b2 (pullrequestreview-6048190087), no blocking findings; squash-merged PR #14 at 5d20cc3; main: 273 tests pass, tsc clean
2026-11-25 0011 dispatched→in-review — PR #14 at dbce2b2, 273 tests pass; review delegated to claudeAgent/claude-opus-5-5 (0011-review-r1)
2026-11-25 0011 proposed→dispatched — Shaun: buttons glow with no feedback; asked for a thumbs-up reply on a tap
2026-11-25 lead error: the 0010 go-live re-registered the webhook with a truncated URL (extraction regex stopped at `%`), so Telegram got 404s from 21:52 to 21:58 UTC on 2026-11-24 and button taps and replies did not arrive; re-registered with the full URL, getWebhookInfo shows 0 pending and no error
2026-11-25 0010 ready→merged→closed — Shaun chose "Merge and go live"; squash-merged PR #13 at b041ece; main: 273 tests pass, tsc clean; inbound webhook task filters cleared (CLI checks owner and chat id); scripts/setup.ts re-run (registered); test alert with buttons sent
2026-11-24 0010 in-review→ready — review r1 approve at dc3d0a6, no blocking findings (30 forged callbacks refused); asked Shaun to approve the merge and the go-live filter change
2026-11-24 0010 dispatched→in-review — PR #13 at dc3d0a6, 273 tests pass; review delegated to claudeAgent/claude-opus-5-5 (0010-review-r1)
2026-11-24 0010 blocked→dispatched — Shaun chose buttons over reactions; spec section rewritten ("One-tap buttons"); brief rewritten as round 2 and sent to the same implementer thread; gates stay untouched
2026-11-24 0010 dispatched→blocked — implementer stopped at scope (draft PR #13, handoffs only): the merge/approve/answer gates verify the alert code against its stored hash (src/commands/gate.ts:138, src/gate/action.ts:71) and a reaction cannot supply it; asked Shaun to choose between weakening the gate proof and inline buttons that carry the code
2026-11-24 0010 proposed→dispatched — Shaun chose "tapped reaction, including merges"; spec Inbound → Reactions added; go-live (allowed updates, webhook filters) stays with the lead after merge
2026-11-24 0009 in-review→merged→closed — review r1 approve at 9b81482, no findings; squash-merged PR #12 at 579074e; main: 261 tests pass, tsc clean. Reactions still wait on Shaun's decision
2026-11-24 0009 dispatched→in-review — PR #12 at 9b81482, 261 tests pass; review delegated to claudeAgent/claude-opus-5-5 (0009-review-r1)
2026-11-24 0008 in-review→merged→closed — review r1 approve at 1640bb6, no blocking findings; squash-merged PR #11 at 7811e53; main: 258 tests pass, tsc clean
2026-11-24 sweep schedule enabled (every 10 min, dry_run: true) after trial sweep 4 completed cleanly in 2 min (4 eligible threads, 1 alert)
2026-11-24 0009 proposed→dispatched — Shaun asked for thumbs-up/down as yes/no; emoji-as-text is this quick item; reactions wait on his decision (weaker proof)
2026-11-24 0008 dispatched→in-review — PR #11 at 1640bb6 (+29/−7), 258 tests pass; review delegated to claudeAgent/claude-opus-5-5 (0008-review-r1)
2026-11-24 0008 proposed→dispatched — README follow-up from the 0007 return handoff; quick lane
2026-11-24 this repo's merge limit raised from 100 to 300 changed lines (`AUTO_MERGE_MAX_LINES`), on Shaun's "Go for a raise to 300 merge all" in the sweep thread; the supervisor's `merge_max_lines` in policy.yaml stays at 100
2026-11-24 0007 ready→merged→closed — Shaun approved; squash-merged PR #10 at c8d08b3; main: 258 tests pass, tsc clean
2026-11-24 0006 ready→merged→closed — Shaun approved; squash-merged PR #9 at d67fb7c; main: 251 tests pass, tsc clean
2026-11-24 0006 in-review→ready — review r2 approve at 1ee594d (pullrequestreview-6034094085), no findings; asked Shaun to approve the merge
2026-11-24 0007 in-review→ready — review r1 approve at 5603102 (pullrequestreview-6034091749), no blocking findings; asked Shaun to approve the merge. README wording follow-up to land after 0006 merges
2026-11-24 0006 changes-requested→in-review — fix pushed at 1ee594d, 251 tests pass; review r2 delegated (0006-review-r2)
2026-11-24 0007 dispatched→in-review — PR #10 at 5603102, 255 tests pass; review delegated to claudeAgent/claude-opus-5-5 (0007-review-r1)
2026-11-24 0007 draft PR #10 opened by the implementer; still waiting on its final message
2026-11-24 0006 in-review→changes-requested — review r1 at 2092029 (pullrequestreview-6034066870): code correct; prompts/inbound.md lost "use only the returned JSON to choose the next action"; implementer resumed (0006-fix-r1), also taking both non-blocking suggestions
2026-11-24 0006 dispatched→in-review — PR #9 at 2092029, 249 tests pass; review delegated to claudeAgent/claude-opus-5-5 (0006-review-r1)
2026-11-24 0007 delegated to codex/gpt-6.2-sol (0007-impl-r1)
2026-11-24 0007 proposed→dispatched — Shaun decided S18 in the sweep thread (keep reply-only and fix the wording; Y on an attention alert sends its recommendation; N dismisses quietly); that thread handed the item to the lead with a draft handoff. Owned files narrowed to avoid overlap with 0006
2026-11-24 0006 delegated to codex/gpt-6.2-sol (0006-impl-r1)
2026-11-24 0006 proposed→dispatched — trial sweep 3 completed cleanly in 6 min (8 threads, 2 alerts, positions saved) but showed `inf run` turns exit 2 into 1 (measured), so refusals look like failures; quick fix under §5a, merge needs Shaun (CLI output change). Interval schedule stays off until it merges
2026-11-24 0005 in-review→ready→merged→closed — review r1 approve at bc8c5fc (pullrequestreview-6033857801); PR #8 squash-merged as 8649955 under §5a; verify passes on main (248 tests)
2026-11-24 0005 dispatched→in-review — PR #8 at bc8c5fc, 248 tests pass; review delegated to claudeAgent/claude-opus-5-5 (0005-review-r1)
2026-11-24 0005 delegated to codex/gpt-6.2-sol (0005-impl-r1)
2026-11-24 0005 blocked→dispatched — 0004 merged; handoff written, includes path normalisation from PR #7 review r2
2026-11-24 0004 in-review→ready→merged→closed — review r2 approve at a9d586c (pullrequestreview-6033788522); PR #7 squash-merged as 18f1e69 under §5a; verify passes on main (247 tests)
2026-11-24 0005 proposed→blocked — trial sweep 2 (dry-run, 7 top-level threads) stopped at 04:40 UTC: `buddy log --outcome recorded` is a usage error (allowed: done, would, refused, asked, error) and the prompt does not list the values; it sent one urgent Telegram alert as designed. No positions advanced. Dispatch after 0004 merges
2026-11-24 0004 changes-requested→in-review — fix pushed at a9d586c, 247 tests pass; review r2 delegated (0004-review-r2)
2026-11-24 0004 in-review→changes-requested — review r1 at 7d32f49 (pullrequestreview-6033760299): checkout check does not limit where the path may come from and runs before the data rule; alert path on failure; brittle test; implementer resumed (0004-fix-r1)
2026-11-24 0004 dispatched→in-review — PR #7 at 7d32f49 (95 changed lines), 247 tests pass; review delegated to claudeAgent/claude-opus-5-5 (0004-review-r1)
2026-11-24 0004 delegated to codex/gpt-6.2-sol (0004-impl-r1)
2026-11-24 0004 proposed→dispatched — Shaun accepted the PR #6 follow-ups (S13, S14)
2026-11-24 0003 ready→merged→closed — Shaun approved; PR #6 squash-merged as 931ae4b at reviewed head 03b7d5b; verify passes on main (245 tests)
2026-11-24 0003 in-review→ready — review r1 approve at 03b7d5b (pullrequestreview-6032324729), two non-blocking findings recorded as S13; spec 0001 Inbound updated to match (header filter optional); asked Shaun to approve the merge (162 lines)
2026-11-24 0003 dispatched→in-review — PR #6 at 03b7d5b, 245 tests pass; review delegated to claudeAgent/claude-opus-5-5 (0003-review-r1)
2026-11-24 0003 delegated to codex/gpt-6.2-sol (0003-impl-r1)
2026-11-24 0003 proposed→dispatched — trial sweep found 246 of 254 unsettled threads are child threads; quick fix under §5a. Go-live so far: webhook task created and registered with Telegram (inbound works); sweep task created, disabled until 0003 merges
2026-11-24 0002 ready→merged→closed — Shaun approved; PR #5 squash-merged as 9fad048 at reviewed head 9ce1107; verify passes on main (244 tests). Telegram owner chat saved and test message delivered
2026-11-24 0002 in-review→ready — review r2 approve at 9ce1107 (pullrequestreview-6030633686), no findings; asked Shaun to approve the merge
2026-11-24 0002 changes-requested→in-review — fix pushed at 9ce1107, 244 tests pass; review r2 delegated (0002-review-r2)
2026-11-24 0002 in-review→changes-requested — review r1 at ec8f604 (pullrequestreview-6030578577): check-position ignores reconciledPosition, so a thread below its reconciled checkpoint is not flagged; plus stable alert fingerprint and empty threads; implementer resumed (0002-fix-r1)
2026-11-24 0002 dispatched→in-review — PR #5 at ec8f604, 240 tests pass; lead authorised narrow edits to src/core/state.ts and counter.ts; review delegated to claudeAgent/claude-opus-5-5 (0002-review-r1)
2026-11-24 0002 delegated to codex/gpt-6.2-sol (0002-impl-r1)
2026-11-24 0002 proposed→dispatched — Shaun chose "fix first, then dry-run"; S10 and S11 as one quick item
2026-11-24 0001 cleanup — Shaun approved: branches orch/0001-t1..t4 deleted locally and on origin (worktrees were already gone); webhook secret MYBUDDY_WEBHOOK_SECRET created in Infisical personal[prod]:/claude-telegram
2026-11-22 0001-t4 in-review→ready→merged→closed — review r3 approve at e0a1f6c (pullrequestreview-6009991899); PR #4 squash-merged as c173081 under Shaun's 0001 merge approval; verify passes on main. All four 0001 tasks merged; go-live setup (Telegram chat, webhook secret, scheduled tasks) waits on Shaun
2026-11-22 0001-t4 changes-requested→in-review — fix pushed at e0a1f6c, 234 tests pass; review r3 delegated (0001-t4-review-r3)
2026-11-22 0001-t4 in-review→changes-requested — review r2 at 2c9c629 (pullrequestreview-6009946376): round-1 findings fixed; new regression, a sweep stopped between reconcile and action skips the thread next time; plus documentation of limits, recovery steps and recommendation truncation; implementer resumed (0001-t4-fix-r2)
2026-11-22 0001-t4 changes-requested→in-review — fix pushed at 2c9c629, 224 tests pass; review r2 delegated (0001-t4-review-r2)
2026-11-22 0001-t4 in-review→changes-requested — review r1 at 3e156a0 (pullrequestreview-6009895901): `buddy log` can forge markers reconcile accepts; `y` to a question does not carry the approved answer; plus false reused-marker pauses, unclear marker collection, no thread note after an inbound merge, duplicate urgent alert. Owned files widened; implementer resumed (0001-t4-fix-r1)
2026-11-22 0001-t4 dispatched→in-review — PR #4 at 3e156a0, 209 tests pass; review delegated to claudeAgent/claude-opus-5-5 (0001-t4-review-r1)
2026-11-22 0001-t4 delegated to codex/gpt-6.2-sol (0001-t4-impl-r1)
2026-11-22 0001-t4 planned→dispatched — handoff written, includes follow-ups S6, S7, S8
2026-11-22 0001-t3 in-review→ready→merged→closed — review r5 approve at 3b8c4e1 (pullrequestreview-6009782760); PR #2 squash-merged as ab2d7e5 under Shaun's 0001 merge approval; verify passes on main
2026-11-22 0001-t3 changes-requested→in-review — cleanup removed at 3b8c4e1, 172 tests pass; review r5 delegated (0001-t3-review-r5)
2026-11-22 0001-t3 in-review→changes-requested — review r4 at cb82d8d (pullrequestreview-6009773292): round-3 findings fixed; two new ones, both in branch cleanup. Lead decision: remove branch deletion from the gate entirely (spec and plan updated); implementer resumed (0001-t3-fix-r4)
2026-11-22 0001-t3 changes-requested→in-review — fix pushed at cb82d8d, 173 tests pass; review r4 delegated (0001-t3-review-r4)
2026-11-22 0001-t3 in-review→changes-requested — review r3 at 9e72385 (pullrequestreview-6009754593): checks and review threads not re-read inside the lock; merge outcome not verified when the CLI exits non-zero after merging. Third round reached: Shaun told; lead continues to a 4th round because findings are converging (7→5→2) and both are concrete; implementer resumed (0001-t3-fix-r3)
2026-11-22 0001-t3 changes-requested→in-review — fix pushed at 9e72385, 124 tests pass; review r3 delegated (0001-t3-review-r3)
2026-11-22 0001-t2 in-review→ready→merged→closed — review r3 approve at 70dccab (pullrequestreview-6009716961); PR #3 squash-merged as 5fa4ee7 under Shaun's 0001 merge approval; verify passes on main
2026-11-22 0001-t3 in-review→changes-requested — review r2 at f63e6c5 (pullrequestreview-6009713769): checks not bound to the head SHA, diff evidence not bound to base/head commits, merge could run before a durable audit record, ambiguous zero-check result, usage failures unaudited; implementer resumed (0001-t3-fix-r2). Lead accepted the residual base-retarget race with a post-merge alarm
2026-11-22 0001-t2 changes-requested→in-review — fix pushed at 70dccab, 56 tests pass; review r3 delegated (0001-t2-review-r3)
2026-11-22 0001-t2 in-review→changes-requested — review r2 at 04eb9f0 (pullrequestreview-6009694175): command variants (`/pause@bot`, extra spaces, trailing words) still relayed; implementer resumed (0001-t2-fix-r2)
2026-11-22 0001-t3 changes-requested→in-review — fix pushed at f63e6c5, 110 tests pass; review r2 delegated (0001-t3-review-r2)
2026-11-22 0001-t2 changes-requested→in-review — fix pushed at 04eb9f0, 49 tests pass; review r2 delegated (0001-t2-review-r2)
2026-11-22 0001-t2 in-review→changes-requested — review r1 at 53bd5da (pullrequestreview-6009652425): reply provenance not checked (chat id, bot sender, stored message id), commands relayed instead of run, forwarded messages trusted, digest falls behind; implementer resumed (0001-t2-fix-r1)
2026-11-22 0001-t3 in-review→changes-requested — review r1 at dc9251d (pullrequestreview-6009643666): 6 P1 + 1 P2 (human proof for approve/answer, head/base race, file-list completeness, host pinning, project-name elevation, fail-closed reads, audit on errors); implementer resumed (0001-t3-fix-r1)
2026-11-22 0001-t2 dispatched→in-review — PR #3 at 53bd5da, 39 tests pass; review delegated to claudeAgent/claude-opus-5-5 (0001-t2-review-r1)
2026-11-22 0001-t3 dispatched→in-review — PR #2 at dc9251d, 83 tests pass; review delegated to codex/gpt-6.2-sol (0001-t3-review-r1)
2026-11-22 0001-t2 delegated to codex/gpt-6.2-sol; 0001-t3 delegated to claudeAgent/claude-sonnet-5-5
2026-11-22 0001-t2, 0001-t3 planned→dispatched — handoffs written
2026-11-22 0001-t1 ready→merged→closed — PR #1 squash-merged as fa19e7a; verify passes on main. Shaun approved merging every 0001 PR that passes cross-model review with tests green (2026-11-22)
2026-11-22 0001-t1 in-review→ready — review r2 approve at c5e0809 (pullrequestreview-6009264145); asked Shaun to approve merge
2026-11-22 0001-t1 changes-requested→in-review — fix pushed at c5e0809, 22 tests pass; review r2 delegated (0001-t1-review-r2)
2026-11-22 0001-t1 in-review→changes-requested — review r1 at df7913f: resolveProject lets the caller pick a more permissive project; implementer resumed (0001-t1-fix-r1)
2026-11-22 0001-t1 dispatched→in-review — PR #1 at df7913f, 19 tests pass; review delegated to claudeAgent/claude-opus-5-5 (0001-t1-review-r1)
2026-11-22 0001-t1 dispatched — delegated to codex/gpt-6.2-sol (0001-t1-impl-r1)
2026-11-22 0001-t1 planned→dispatched — handoff written
2026-11-22 0001 proposed→planned — spec approved by Shaun; plan has 4 tasks

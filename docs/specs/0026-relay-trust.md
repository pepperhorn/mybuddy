# 0026 — Leads can trust and act on Mybuddy's relays and merge approvals

- **Status:** approved (Shaun chose "All five (Recommended)" in the Mybuddy sweep thread, 2026-12-05)
- **Ledger:** 0026 · **Plan:** ../plans/0026-relay-trust.md
- **Author:** lead · **Date:** 2026-12-05

## Problem

Shaun asked why "some leads are refusing to take a merge from you". The sweep thread checked the audit log (`~/.local/state/mybuddy/audit.jsonl`, since 2026-11-26) and how the receiving threads reacted to 24 `[mybuddy #…]` posts. Leads refused or held off on 13 of the 24.

1. **Merges can't succeed in ph-orch repos.** 17 of 18 owner-approved merge alerts were refused, almost all with "pull request is a draft" (`src/gate/merge.ts:32`). ph-orch leads keep PRs as drafts until their own merge step (kit `orch-dispatch` F.2 runs `gh pr ready`). Another 50 `merge:auto` refusals were mostly a draft plus over 100 lines; dry run is still on.
2. **Relays post the sweep's advice to Shaun as if it were his decision.** On `y` to an attention alert, `src/commands/inbound.ts` (the `threadAlert && action.type === "none"` branch) relays `alert.recommendation` verbatim. Those texts are written to Shaun, e.g. "Reply 'merge 28' in the thread…", "Run npm login…", "Check your inbox…", "Answer both questions…". This caused about 8 refusals.
3. **Approvals name nothing.** `go_ahead` posts "Shaun approved the proposed work." (`prompts/inbound.md`, `go_ahead` bullet). This caused 3 refusals.
4. **Leads can't verify the sender.** Posts show `createdBy: agent` from the inbound thread. "Came from another agent thread, not from you" was given 13 times. Leads are right to refuse when nothing lets them check.
5. **Some asks only Shaun can do.** These are `npm login` or publish, approval sheets recorded under his account, and inbox checks. Mybuddy still offered a `y` relay for them, which caused 5 refusals.
6. **Repeat asks.** The same question went out several times (merge 28 three times, two npm posts in drumlet). Six posts only repeated the lead's own question.

Examples, with audit ids:
- voices-site 2c01ef16: 1ef23afc, 9be472f7, 11f7c0e5
- pepperhorn-platform 5049e987: 0c0471f8
- drumlet fc52d594: e7f1b180, b1bd4444
- becreative 9e9a527d: 982218cf, 6f55ccfc
- crf-stamps 8df4fc24: b3b7ddc4, 4e46b88c
- module 9daca124: 39cbed5a, 64498fbd

Leads did act when the post named the decision, or after they verified it in the relay thread, e.g. pepperhorn-platform audit 27e71c48: "Verified in the relay thread: you pressed Approve on 'OK to promote Primary to staging with the 0308 fix'".

## Goals

- **A. Relays state Shaun's decision and name the item.**
  - Every thread post Mybuddy makes for an owner decision reads as Shaun's decision: `Shaun decided via Telegram (alert #<id>): <decision>`.
  - The decision names the PR and head, the request, or the work.
  - An approval includes what was approved: the alert's title, ask and recommendation, not only "Shaun approved the proposed work.".
  - The sweep phrases every relayable `--recommend` as the instruction to the thread in Shaun's voice ("Merge PR #28 at abc1234."), never as an instruction to Shaun ("Reply X in the thread…"). If it can't, it sends a question alert, which is answered in words.
- **B. Leads can verify a relay.**
  - New read-only command `buddy verify --marker <id> --thread <threadId>`. Any agent can run it safely.
  - It reports whether the marker belongs to an owner-proven inbound or gate decision for that thread, with the decision text, its time and its alert id.
  - It ships with a ph-orch kit rule (template AGENTS.md §5a and the kit CLAUDE.md): a Mybuddy post whose marker `buddy verify` confirms for this thread counts as the human's decision, for exactly what it names and nothing wider. Other repos need a documented absolute path or wrapper to run it.
- **C. In ph-orch repos, merges go to the lead.**
  - In a repo with `.ph-orch.json` on its default branch, Mybuddy never calls `gh pr merge`.
  - Shaun's merge approval is relayed (verifiable per A and B) as `Shaun approves merging PR #N at head <sha>`, and the lead runs its own gates and merge.
  - The sweep sends no merge alert for a draft PR it can't merge.
  - When a ph-orch thread asks Shaun to merge, the sweep uses a merge alert; a yes becomes the relay above, naming the PR and head (decided in T3, PR #31).
  - Repos without `.ph-orch.json` keep the gate's own merge path.
- **D. No relay for owner-only actions.**
  - An alert for something only Shaun can do (credentials, publishing, approvals recorded under his account, inbox checks) offers no `y` or Approve button.
  - Its text says so, and `y` to it relays nothing.
- **E. No repeat asks.**
  - Mybuddy doesn't alert again, or relay again, a question the thread already put to Shaun that is still open (same request id or decision fingerprint).
  - Reminders follow the existing reminder rules only.

## Non-goals

- Owner proof stays exactly as it is: a proven reply or alert code, markers minted only by the authorising audit entry, and no alert codes in text.
- Merge limits are unchanged. Dry run is unchanged except for one decision (Shaun, 2026-12-05, "Relay ok in dry run"): an owner-proven ph-orch merge approval is relayed to the lead even in dry run, because the relay merges nothing (0026-t7, PR #34). Dry run still blocks auto merges; an owner-approved non-ph-orch merge already went ahead in dry run before this item and still does (`src/gate/merge.ts:54-69`).
- No cryptographic signing. Verification means reading Mybuddy's own audit log on this machine.
- Accepted residuals for `bin/buddy-verify` (a caller would have to set these up on purpose): `PATH`, `LD_PRELOAD`, and running the wrapper inside the caller's own `unshare` mount namespace. Since 0030 (PR #38) the wrapper reads the home folder from passwd, so `HOME` is no longer a residual.

## User-visible behaviour

- **Thread post on `y` to an attention alert:**
  `[mybuddy #<audit>] Shaun decided via Telegram (alert #<id>, "<title>"): <recommendation>`
  The recommendation is written as the instruction to the thread.
- **Approval post:**
  `[mybuddy #<audit>] Shaun approved via Telegram (alert #<id>, "<title>"): <ask> → <recommendation>`
- **ph-orch merge approval:**
  `[mybuddy #<audit>] Shaun approves merging PR #N at head <sha7> (alert #<id>). Run your own merge gates; this is not a merge.`
- **`buddy verify` output:**
  `{ verified: true|false, marker, threadId, at, alertId, decision, reason? }`
  - Exit 0 when verified, 2 when not. It never prints alert codes.
  - Marker forms accepted: `#<id>`, `<id>` and `[mybuddy #<id>]`.
- **Owner-only alert on Telegram:** no buttons. The text ends "Only you can do this. No reply is needed; Mybuddy will not relay it."

## Constraints

- Code paths that act stay fail-closed.
- `verify` reads state and the audit log only, and takes no lock it doesn't need for a consistent read.
- Old state and audit files still load.
- Use `bun run ci` to verify.

## Acceptance criteria

- [ ] **AC1** — A `y` relay on an attention alert posts `Shaun decided via Telegram (alert #id, "title"): …`. A test pins the format.
- [ ] **AC2** — A `go_ahead` names the alert id, title and approved text. "Shaun approved the proposed work." no longer appears anywhere.
- [ ] **AC3** — `prompts/sweep.md` tells the sweep to write `--recommend` as the instruction to the thread, gives examples of both wrong and right forms, and routes the cases it can't phrase that way to a question alert.
- [ ] **AC4** — The audit entry behind a relay, go_ahead, answer or merge note records the decision text that was posted (or its sha256), so `verify` can return it.
- [ ] **AC5** — `buddy verify` returns `verified: true` only for a marker whose audit entry is an owner-proven inbound or gate decision (`origin` inbound or gate, outcome done, action relay, deny, approve, answer or merge) for that exact thread. It refuses a wrong thread, an unknown id and agent-origin entries. Tests cover each case.
- [ ] **AC6** — In a ph-orch repo, a merge decision never calls `gh pr merge`. It posts the approval relay from C. The sweep prompt sends no merge alert for a draft PR. Non-ph-orch repos are unchanged, and tests show both.
- [ ] **AC7** — `buddy notify --owner-only` (or equivalent) sends an alert without buttons and with the owner-only text, and `y` to it relays nothing. The sweep prompt lists the owner-only categories.
- [ ] **AC8** — Repeat asks are deduped: a second alert with the same request id or decision fingerprint as an open alert on that thread sends nothing new, and reminders still follow `reminderDue`.
- [ ] **AC9** — A ph-orch kit PR adds the verified-relay rule to the template AGENTS.md §5a and the kit CLAUDE.md, with the `buddy verify` invocation.
- [ ] **AC10** — `bun run ci` passes on main after each merge.

## Open questions

None; Shaun approved all five (2026-12-05). The implementer chooses the exact `--owner-only` flag name and the ph-orch detection method (GitHub contents API for `.ph-orch.json` on the default branch is the expected one) and records them under "Decisions made".

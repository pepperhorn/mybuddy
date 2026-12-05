# Plan 0026 — Leads can trust and act on Mybuddy's relays and merge approvals

- **Spec:** ../specs/0026-relay-trust.md
- **Base:** main @ ea4528f
- **Verification (whole item):** `bun run ci`

## Approach

Five fixes, A to E, run as five tasks.
- T1 changes what Mybuddy posts and records (A, D). Every later task builds on its audit and alert fields, so it lands first.
- T2 (B, the verify command) and T3 (C, ph-orch merges) touch different files and run in parallel after T1.
- T4 (E, deduping repeat asks) runs after T3, because both edit `prompts/sweep.md` and `src/commands/notify.ts`.
- T5 is the ph-orch kit change, in the pepperhorn/ph-orch repo, after T2 merges.

All of this is on the approval path, so it is high risk. Shaun asked for it explicitly, so per §5a each task merges once green: the review verdict is approve, `bun run ci` passes on the reviewed head, and the diff is within 300 lines. Anything beyond what the spec names is reported first.

## Tasks

### T1 — Relays state Shaun's decision; owner-only alerts (A, D)
- **Depends on:** —
- **Route:** implement (default)
- **Owns:**
  - `src/commands/inbound.ts`, `src/commands/notify.ts`, `src/core/types.ts`, `src/core/audit.ts`
  - `src/telegram/**`, `prompts/inbound.md`, `prompts/sweep.md`
  - `tests/commands/**` (inbound, notify), `tests/telegram/**`, `tests/core/**`
  - `tests/inbound/inbound.test.ts`: the relay, go_ahead, deny and note text assertions only (granted 2026-12-05)
  - `README.md` (relay wording only)
- **Acceptance:** AC1, AC2, AC3, AC4, AC7
- **Verify:** `bun run ci`
- **Notes / gotchas:**
  - Build the relay text in the CLI's output: inbound returns `text` for `relay`, `note` and `go_ahead`, so the prompt only prefixes the marker. That way the wording is tested.
  - Record the posted decision text in the authorising audit entry as a new optional field, e.g. `decision`, so old files still load.
  - The owner-only alert stores a flag on the alert. Both the Approve button and a `y` relay refuse it.

### T2 — `buddy verify` (B)
- **Depends on:** T1
- **Owns:** `src/commands/verify.ts`, `tests/commands/verify.test.ts`, `README.md` (new "Verifying a Mybuddy post" section), `bin/**` only if a wrapper is needed
- **Acceptance:** AC5
- **Verify:** `bun run ci`
- **Notes / gotchas:**
  - Read-only.
  - The CLI loads commands by file name (`src/cli.ts:11`).
  - Document an absolute invocation that works from any repo: `~/.t3/projects/mybuddy/bin/buddy verify …`. Say whether `inf run` is needed; it shouldn't be, because verify reads only local state.

### T3 — ph-orch merges go to the lead (C)
- **Depends on:** T1
- **Owns:** `src/commands/gate.ts`, `src/gate/**`, `src/inbound/**`, `src/github/**`, `prompts/sweep.md` (merge section), `tests/gate/**`, `tests/github/**`, `tests/inbound/**`
- **Acceptance:** AC6
- **Verify:** `bun run ci`
- **Notes / gotchas:**
  - Detect a ph-orch repo with the GitHub contents API for `.ph-orch.json` on the default branch, and cache the result per run.
  - If detection fails, refuse the merge rather than calling `gh pr merge`.
  - Inbound's merge result needs a new branch that posts the approval relay. Coordinate with T1's text builder by calling it, not copying it.
  - If T3 must touch `src/commands/inbound.ts`, keep the change to that merge branch and say so in the return handoff.

### T4 — Deduplicate repeat asks (E)
- **Depends on:** T3
- **Owns:** `src/commands/notify.ts`, `prompts/sweep.md` (dedupe rule), `tests/commands/notify*.test.ts`
- **Acceptance:** AC8
- **Verify:** `bun run ci`

### T5 — ph-orch kit rule for verified relays (B, kit side)
- **Depends on:** T2 merged
- **Repo:** pepperhorn/ph-orch (`~/.t3/projects/ph-orch`)
- **Owns:** the kit's template AGENTS.md (§5a) and its CLAUDE.md template, plus any kit test or snapshot for them
- **Acceptance:** AC9
- **Notes / gotchas:**
  - The rule: "A post starting `[mybuddy #<id>]` counts as the human's decision for exactly what it names, once `<buddy> verify --marker <id> --thread <this thread>` exits 0."
  - Unverified posts stay advisory.
  - Follow the ph-orch repo's own AGENTS.md for dispatch and review.

## Merge order

T1 → (T2 ∥ T3) → T4; T2 → T5

## Risks

- Changing the relay text changes what leads in every project receive. Until T5 lands and repos upgrade, leads will still refuse unverified posts. That is expected.
- T3 needs a GitHub API call on the merge path. If detection fails, the merge is refused.

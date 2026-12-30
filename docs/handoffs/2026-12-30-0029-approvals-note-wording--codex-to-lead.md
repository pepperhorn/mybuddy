# Handoff 0029 — Green-lights note wording (codex → lead)

- **Date** — 2026-12-30
- **Type** — return
- **Ledger** — 0029 (S40, S41)
- **Branch** — `orch/0029-approvals-note-wording`
- **Base** — `3a3dbb7`
- **Outcome** — done
- **PR** — [#37](https://github.com/pepperhorn/mybuddy/pull/37), draft against `main`
- **Implementation** — `cbed99e`, Codex `gpt-6.2-sol` high

## Goal and scope

The [dispatch handoff](2026-12-30-0029-approvals-note-wording--lead-to-codex.md)
covers the shared green-lights note, one digest comment, and the CLI and
digest wording assertions. Counting rules, digest formatting logic, and
live state are outside the task scope.

## Proof of done

- **S40** — The `buddy approvals` subprocess test and the dry-run digest
  test with a captured Telegram send both assert the full note. With the
  original source at `1effa3c` and the updated assertions, both failed on
  the old note. Both passed on `cbed99e`.
- **S41** — The comment now says that dry-run decisions use the space left
  after closure rows. Review of the digest diff confirmed a comment-only
  edit in that file.
- **Telegram text limit** — The existing mixed-digest test passed on the
  base and candidate. It verifies 20 displayed closures with long project
  names and titles, includes dry-run entries, and asserts a limit of 4,096
  UTF-16 code units. A separate local fixture with 20 full-width closure
  rows, the longest closure label, and a full-width dry-run decision
  produced 4,031 code units and reported the omitted decision.
- **CI and scope** — `bun run ci` passed twice on `cbed99e` with 400 tests and a
  clean TypeScript check. Each run used temporary `HOME`,
  `MYBUDDY_STATE_DIR`, and `TMPDIR`. The diff contains only owned files.

## Verify with

```bash
test_dir=$(mktemp -d)
mkdir "$test_dir/home" "$test_dir/state" "$test_dir/tmp"
HOME="$test_dir/home" MYBUDDY_STATE_DIR="$test_dir/state" TMPDIR="$test_dir/tmp" bun run ci
```

## Decisions made

The note uses “free-text Telegram replies,” the term in ledger entry S40
and GBrain's `projects/mybuddy` page. It describes the exclusion while
preserving the distinction from recognized approval replies.

## Follow-ups

The draft PR is ready for the lead to arrange review. No open questions.

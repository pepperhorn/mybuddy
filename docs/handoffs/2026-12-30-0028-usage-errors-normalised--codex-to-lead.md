# Handoff for 0028 · CLI usage errors · Codex to lead

- **Date** 2026-12-30
- **Type** Return
- **Outcome** Done
- **Dispatch and acceptance criteria** [0028 dispatch handoff](2026-12-30-0028-usage-errors-normalised--lead-to-codex.md)
- **Branch** `orch/0028-usage-errors-normalised` in the assigned T3 worktree
- **Draft PR** [Find the PR by its head branch](https://github.com/pepperhorn/mybuddy/pulls?q=is%3Apr+head%3Aorch%2F0028-usage-errors-normalised)
- **Commits** `17848f7` acknowledges the dispatch. `39c02a7` implements and tests it.

## Proof of done

- **Flag diagnostics.** Parser tests cover unknown flags, missing and empty values, positional arguments, duplicates, and arguments supplied to boolean flags. Each error begins with `Usage:` and preserves the diagnostic.
- **Reconcile side effects.** Tests exercise negative, fractional, and unsafe integer values for both `--position` and `--skip-to`. Each error is a usage error, the temporary state directory stays empty, and the send callback is never called. Direct CLI probes returned exit 1 for `--position=-1` and `--skip-to=9007199254740992` and left the state directory empty.
- **CLI entry points.** `bin/buddy` returns exit 1 and a JSON error with the original diagnostic after `Usage:` for `gate merge --pr`, `gate merge --badflag`, and `reconcile --thread`. The malformed reconcile call writes no files to the temporary state directory.
- **Existing callers.** The gate usage-audit regression and the verify and approvals suites pass. No existing assertions outside the owned tests require an update.
- **CI and scope.** `bun run ci` passed 412 tests and TypeScript on `39c02a7` with temporary home and state directories. Only the two owned source files, two test files, and the 0028 handoffs are in the diff.

All 12 new cases failed on baseline `3a3dbb7` at the missing `Usage:` prefix and passed on the candidate.

## Decisions made

- Preserve the original capitalization and detail from `node:util`. Wrap only errors in its `ERR_PARSE_ARGS_` family and retain the original error as the cause.
- The existing gate audit records malformed attempts. Reconcile rejects invalid positions before processing any markers.

## Verify with

```bash
fixture_dir=$(mktemp -d)
mkdir "$fixture_dir/home" "$fixture_dir/state"
HOME="$fixture_dir/home" MYBUDDY_STATE_DIR="$fixture_dir/state" bun --no-env-file run ci
```

## Context and follow-ups

GBrain project context came from `projects/mybuddy`. The earlier review reproduced the raw diagnostics and identified the gate audit behavior. [PR #35](https://github.com/pepperhorn/mybuddy/pull/35)

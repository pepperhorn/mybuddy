# Handoff: 0029 — Green-lights note wording and a wrong digest comment (lead → codex)

- **Date:** 2026-12-30
- **Type:** quick
- **Ledger:** 0029 (suggestions S40, S41) · **Spec:** none · **Plan:** none
- **Branch:** orch/0029-approvals-note-wording · **Worktree:** created by T3
- **Base commit:** 56c6652
- **Status:** closed

## Goal
Two small fixes from the PR #36 review (pullrequestreview-6552208384):
- **S40:** `approvalsNote` in `src/commands/approvals.ts` says only that merges approved in a T3 thread aren't counted. Make it also say that typed-out Telegram replies aren't counted, so a low number doesn't look complete. Suggested text: `Not counted: merges approved directly in a T3 thread, or by a typed Telegram reply.` Keep it short; it goes in the digest.
- **S41:** a comment in `src/commands/digest.ts` claims there is always room for dry-run decisions after 20 closure rows. That's false at full row width. Correct the comment to say what actually holds. Don't change behaviour.

## Files you own
- `src/commands/approvals.ts`
- `src/commands/digest.ts` (the comment only)
- `tests/commands/approvals.test.ts`
- `tests/telegram/telegram.test.ts` (note assertions only)
- `README.md` (only if it quotes the note)
- your own 0029 handoff files

## Acceptance criteria
- [ ] The note names both exclusions, and the command and digest tests assert the new text.
- [ ] The digest comment is accurate. Behaviour is unchanged.
- [ ] The worst-case digest still fits `TELEGRAM_TEXT_LIMIT`. The existing length test passes, or adjust it within your files.
- [ ] `bun run ci` passes. Tests use a temp `MYBUDDY_STATE_DIR` and `HOME`.

## Verify with
```bash
bun run ci
```

## Receiver ack

I’ll update the shared green-lights note to name both exclusions, assert the wording in the approvals command and digest tests, and correct the digest comment about available space. I’ll run CI with temporary state and a temporary home. No open questions.

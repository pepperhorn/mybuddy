import type { Alert, ProjectPolicy } from "../core/types";
import { parsePrUrl, samePr, type PrFacts } from "../github/pr";

export const DRY_RUN_REASON = "dry run: would merge but took no action";

export interface MergeContext {
  paused: boolean;
  dryRun: boolean;
  /** Present only when the caller proved Shaun approved (alert code verified). */
  human?: { alert: Alert };
}

export interface MergeDecision {
  allowed: boolean;
  reasons: string[];
  mode: "auto" | "human";
}

/** True when `path` matches any deny glob. Dotfiles, nested paths and case differences all match. */
export function matchesDenyPath(path: string, patterns: string[]): string | undefined {
  const lower = path.toLowerCase();
  return patterns.find((pattern) => new Bun.Glob(pattern.toLowerCase()).match(lower));
}

export function mergeAlertReasons(facts: Pick<PrFacts, "repo" | "number" | "headSha">, alert: Alert): string[] {
  const action = alert.action;
  if (action.type !== "merge") return ["alert is not a merge alert"];
  let target: ReturnType<typeof parsePrUrl> | undefined;
  try {
    target = parsePrUrl(action.prUrl);
  } catch {
    // An invalid target is also a mismatch.
  }
  const reasons: string[] = [];
  if (!target || !samePr(target, facts)) reasons.push("alert is for a different pull request");
  if (action.headSha !== facts.headSha) reasons.push("head commit changed since the alert was sent");
  return reasons;
}

export function decideMerge(facts: PrFacts, pp: ProjectPolicy, ctx: MergeContext): MergeDecision {
  const reasons: string[] = [];
  const mode = ctx.human ? "human" : "auto";

  // Always required, whoever asks.
  if (facts.state !== "OPEN") reasons.push(`pull request is ${facts.state}, not OPEN`);
  if (ctx.paused) reasons.push("supervisor is paused");
  if (facts.isDraft) reasons.push("pull request is a draft");
  if (facts.baseRef !== facts.defaultBranch) {
    reasons.push(`base ${facts.baseRef} is not the default branch ${facts.defaultBranch}`);
  }
  if (facts.checks.failed > 0) reasons.push(`${facts.checks.failed} check(s) failed`);
  if (facts.checks.pending > 0) reasons.push(`${facts.checks.pending} check(s) pending`);

  if (ctx.human) {
    reasons.push(...mergeAlertReasons(facts, ctx.human.alert));
  } else {
    if (pp.merge !== "auto") reasons.push(`merge policy is ${pp.merge}, not auto`);
    if (pp.merge_deploys_prod) reasons.push("project deploys to production on merge");
    if (facts.checks.total === 0) reasons.push("no checks reported");
    if (!facts.filesComplete) reasons.push("changed-file evidence is incomplete");
    const lines = facts.additions + facts.deletions;
    if (lines > pp.merge_max_lines) reasons.push(`${lines} changed lines exceeds the limit of ${pp.merge_max_lines}`);
    for (const file of facts.files) {
      const pattern = matchesDenyPath(file, pp.deny_paths);
      if (pattern) reasons.push(`${file} matches protected path ${pattern}`);
    }
    if (facts.unresolvedThreads > 0) reasons.push(`${facts.unresolvedThreads} unresolved review thread(s)`);
    // Last, so a dry run only reads as "would merge" when nothing else blocks it.
    if (ctx.dryRun) reasons.push(DRY_RUN_REASON);
  }

  return { allowed: reasons.length === 0, reasons, mode };
}

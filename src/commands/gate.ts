import { readFile } from "node:fs/promises";
import type { CommandResult } from "../cli";
import { audit } from "../core/audit";
import { isDryRun, loadPolicy, resolveProject } from "../core/policy";
import { verifyAlertCode } from "../core/alerts";
import { withState } from "../core/state";
import type { Alert } from "../core/types";
import { gateAction } from "../gate/action";
import { parseFlags, required } from "../gate/args";
import { decideMerge, DRY_RUN_REASON } from "../gate/merge";
import { defaultGh, getPr, mergePr, type GhRunner } from "../github/pr";

export interface GateDeps {
  gh?: GhRunner;
  policyPath?: string;
}

export async function run(args: string[]): Promise<CommandResult> {
  return runGate(args);
}

export async function runGate([action, ...args]: string[], deps: GateDeps = {}): Promise<CommandResult> {
  switch (action) {
    case "merge":
      return gateMerge(args, deps);
    case "approve":
    case "answer": {
      const flags = parseFlags(args, {
        thread: "string", project: "string", summary: "string", human: "boolean", alert: "string",
      });
      const usage = `gate ${action} --thread <id> --project <name> --summary <text> [--human --alert <id>]`;
      required(flags, ["thread", "project", "summary"], usage);
      if (Boolean(flags.human) !== (flags.alert !== undefined)) throw new Error(`Usage: ${usage}`);
      return gateAction(loadPolicy(deps.policyPath), {
        kind: action,
        thread: flags.thread!,
        project: flags.project!,
        summary: flags.summary!,
        human: flags.human ? { alertId: flags.alert! } : undefined,
      });
    }
    default:
      throw new Error("Unknown gate command");
  }
}

async function gateMerge(args: string[], deps: GateDeps): Promise<CommandResult> {
  const flags = parseFlags(args, { pr: "string", project: "string", alert: "string", "code-file": "string" });
  const usage = "gate merge --pr <url> --project <name> [--alert <id> --code-file <path>]";
  required(flags, ["pr", "project"], usage);
  if ((flags.alert === undefined) !== (flags["code-file"] === undefined)) throw new Error(`Usage: ${usage}`);

  const gh = deps.gh ?? defaultGh;
  const policy = loadPolicy(deps.policyPath);
  const code = flags["code-file"] === undefined ? undefined : (await readFile(flags["code-file"], "utf8")).trim();
  const facts = await getPr(flags.pr!, gh);
  // Policy comes from the repository GitHub reports. --project is only an audit label.
  const pp = resolveProject(policy, { repo: facts.repo });
  const label = flags.project!;

  // One withState for the whole decision, so pause and the alert cannot change under us.
  return withState(async (s): Promise<CommandResult> => {
    let human: { alert: Alert } | undefined;
    let note: string | undefined;
    if (flags.alert !== undefined && code !== undefined) {
      if (verifyAlertCode(s, flags.alert, code)) human = { alert: s.alerts[flags.alert] };
      else note = "alert code not accepted; judged as an automatic merge";
    }

    const decision = decideMerge(facts, pp, { paused: s.paused, dryRun: isDryRun(policy, s), human });
    const saw = `${facts.repo}#${facts.number} @ ${facts.headSha.slice(0, 7)} +${facts.additions}/-${facts.deletions}, checks ${facts.checks.passed}/${facts.checks.total}`;
    const rule = human ? `merge:human alert ${human.alert.id}` : `merge:${pp.merge}`;
    const result = { mode: decision.mode, pr: { repo: facts.repo, number: facts.number, headSha: facts.headSha }, ...(note ? { note } : {}) };

    if (decision.allowed) {
      try {
        await mergePr(facts, pp.merge_method, gh);
      } catch (error) {
        await audit({ project: label, saw, did: "merge failed", rule, outcome: "error" });
        throw error;
      }
      if (human) human.alert.status = "resolved";
      const entry = await audit({ project: label, saw, did: `merged (${pp.merge_method}, branch deleted)`, rule, outcome: "done" });
      return { exit: 0, out: { allowed: true, merged: true, reasons: [], auditId: entry.id, ...result } };
    }

    if (decision.mode === "auto" && decision.reasons.length === 1 && decision.reasons[0] === DRY_RUN_REASON) {
      const entry = await audit({ project: label, saw, did: "would have merged", rule, outcome: "would" });
      return { exit: 0, out: { allowed: false, merged: false, dryRun: true, reasons: decision.reasons, auditId: entry.id, ...result } };
    }

    const entry = await audit({ project: label, saw, did: `refused: ${decision.reasons.join("; ")}`, rule, outcome: "refused" });
    return { exit: 2, out: { allowed: false, merged: false, reasons: decision.reasons, auditId: entry.id, ...result } };
  });
}

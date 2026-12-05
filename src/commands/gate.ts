import { readFile } from "node:fs/promises";
import type { CommandResult } from "../cli";
import { verifyAlertCode } from "../core/alerts";
import { auditGate } from "../core/audit";
import { isDryRun, loadPolicy, resolveProject } from "../core/policy";
import { withState } from "../core/state";
import type { Alert, AuditEntry, Policy } from "../core/types";
import { gateAction } from "../gate/action";
import { parseFlags, required } from "../gate/args";
import { decideMerge, DRY_RUN_REASON, mergeAlertReasons } from "../gate/merge";
import { defaultGh, getPrFacts, getPrMeta, isPhOrchRepo, mergePr, parsePrUrl, PrFactsError, readOutcome, refreshMutable, revalidatePr, type GhRunner, type MergeReadback, type PrFacts } from "../github/pr";

export interface GateDeps {
  gh?: GhRunner;
  policyPath?: string;
  decisionText?: string;
}

export async function run(args: string[]): Promise<CommandResult> {
  return runGate(args);
}

type ErrorAudit = { threadId?: string; project?: string; saw: string; rule: string };

/**
 * Records a failed attempt. `did` is always a fixed label: never an approval
 * code, file contents or raw subprocess output.
 */
async function auditError(e: ErrorAudit, did: string): Promise<AuditEntry | undefined> {
  try {
    return await auditGate({ ...e, did, outcome: "error" });
  } catch {
    return undefined; // the original failure is what matters
  }
}

function safeLabel(error: unknown): string {
  return error instanceof PrFactsError ? error.message : "unexpected error";
}

async function loadPolicySafely(path: string | undefined, e: ErrorAudit): Promise<Policy> {
  try {
    return loadPolicy(path);
  } catch (error) {
    await auditError(e, "policy unavailable");
    throw error;
  }
}

async function readCode(file: string, e: ErrorAudit): Promise<string> {
  try {
    return (await readFile(file, "utf8")).trim();
  } catch {
    await auditError(e, "code file unreadable");
    throw new Error("Could not read the code file");
  }
}

/** A recognised action invoked with bad options is still an attempt: audit it, with no raw arguments. */
async function parseOrAudit<T>(action: string, parse: () => T): Promise<T> {
  try {
    return parse();
  } catch (error) {
    await auditError({ saw: `gate ${action} invoked`, rule: `gate ${action}` }, "usage error: invalid or missing options");
    throw error;
  }
}

export async function runGate([action, ...args]: string[], deps: GateDeps = {}): Promise<CommandResult> {
  switch (action) {
    case "merge":
      return gateMerge(args, deps);
    case "approve":
    case "answer": {
      const flags = await parseOrAudit(action, () => {
        const f = parseFlags(args, {
          thread: "string", project: "string", summary: "string",
          human: "boolean", alert: "string", "code-file": "string", request: "string",
        });
        const usage = `gate ${action} --thread <id> --project <name> --summary <text> [--human --alert <id> --code-file <path>${action === "answer" ? " [--request <id>]" : ""}]`;
        required(f, ["thread", "project", "summary"], usage);
        const proof = [f.alert, f["code-file"]];
        const humanOk = f.human
          ? proof.every((x) => x !== undefined) && (f.request === undefined || action === "answer")
          : proof.every((x) => x === undefined) && f.request === undefined;
        if (!humanOk) throw new Error(`Usage: ${usage}`);
        return f;
      });
      const e: ErrorAudit = { threadId: flags.thread!, project: flags.project!, saw: `${action} relayed for Shaun`, rule: `gate ${action}` };
      const policy = await loadPolicySafely(deps.policyPath, e);
      const human = flags.human
        ? { alertId: flags.alert!, code: await readCode(flags["code-file"]!, e), requestId: flags.request, decision: deps.decisionText }
        : undefined;
      return gateAction(policy, { kind: action, thread: flags.thread!, project: flags.project!, summary: flags.summary!, human });
    }
    default:
      throw new Error("Unknown gate command");
  }
}

async function gateMerge(args: string[], deps: GateDeps): Promise<CommandResult> {
  const flags = await parseOrAudit("merge", () => {
    const f = parseFlags(args, { pr: "string", project: "string", thread: "string", alert: "string", "code-file": "string" });
    const usage = "gate merge --pr <url> --project <name> [--thread <id>] [--alert <id> --code-file <path>]";
    required(f, ["pr", "project"], usage);
    if ((f.alert === undefined) !== (f["code-file"] === undefined)) throw new Error(`Usage: ${usage}`);
    return f;
  });

  const gh = deps.gh ?? defaultGh;
  const label = flags.project!;
  let target = "unparseable pull request URL";
  try {
    const p = parsePrUrl(flags.pr!);
    target = `${p.repo}#${p.number}`;
  } catch { /* getPrMeta reports the failure below. */ }
  const e: ErrorAudit = { threadId: flags.thread, project: label, saw: `merge attempt for ${target}`, rule: "gate merge" };

  const policy = await loadPolicySafely(deps.policyPath, e);
  const code = flags["code-file"] === undefined ? undefined : await readCode(flags["code-file"], e);
  let meta;
  let facts: PrFacts | undefined;
  try {
    meta = await getPrMeta(flags.pr!, gh);
    const phOrch = await isPhOrchRepo(meta, gh).catch((error) =>
      error instanceof PrFactsError ? error.message : "could not check .ph-orch.json on the default branch");
    if (typeof phOrch === "string") {
      const entry = await auditGate({ ...e, did: `refused: ${phOrch}`, outcome: "refused" });
      return { exit: 2, out: { allowed: false, merged: false, reasons: [phOrch], auditId: entry.id } };
    }
    if (!phOrch) facts = await getPrFacts(meta, gh);
    else if (code !== undefined) {
      const current = await getPrMeta(flags.pr!, gh);
      if (current.defaultBranch !== meta.defaultBranch) throw new PrFactsError("default branch changed during ph-orch detection");
      meta = current;
    }
  } catch (error) {
    const reason = safeLabel(error);
    await auditError(e, `fact collection failed: ${reason}`);
    throw new Error(`Could not collect pull request facts: ${reason}`);
  }
  // One withState for the whole decision, so pause and the alert cannot change under us.
  return withState(async (s): Promise<CommandResult> => {
    let human: { alert: Alert } | undefined;
    let note: string | undefined;
    if (flags.alert !== undefined && code !== undefined) {
      if (verifyAlertCode(s, flags.alert, code)) human = { alert: s.alerts[flags.alert] };
      else note = "alert code not accepted; judged as an automatic merge";
    }

    const threadId = human?.alert.threadId ?? flags.thread;
    if (human && flags.thread !== undefined && flags.thread !== threadId) {
      const reason = "alert is for a different thread";
      const entry = await auditGate({ ...e, did: `refused: ${reason}`, outcome: "refused" });
      return { exit: 2, out: { allowed: false, merged: false, reasons: [reason], auditId: entry.id } };
    }

    const dryRun = isDryRun(policy, s);
    if (!facts) {
      const { repo, number, headSha, isDraft, state } = meta;
      const base = { merged: false, phOrch: true, mode: human ? "human" : "auto", pr: { repo, number, headSha, isDraft, state } };
      const context = { ...e, threadId, rule: human ? `merge:human alert ${human.alert.id}` : "merge:auto" };
      const reasons = human ? mergeAlertReasons(meta, human.alert) : ["ph-orch repo: the lead merges"];
      if (human && state !== "OPEN") reasons.push(`pull request is ${state}, not OPEN`);
      if (human && s.paused) reasons.push("supervisor is paused");
      if (human && dryRun) reasons.push("dry run: did not relay merge approval");
      if (!human || reasons.length) {
        const entry = await auditGate({ ...context, did: `refused: ${reasons.join("; ")}`, outcome: "refused" });
        return { exit: 2, out: { ...base, allowed: false, reasons, auditId: entry.id } };
      }
      const alertId = human.alert.id;
      const text = `Shaun approves merging PR #${number} at head ${headSha.slice(0, 7)} (alert #${alertId}). Run your own merge gates; this is not a merge.`;
      const entry = await auditGate({ ...context, did: "relayed merge approval to the lead", outcome: "done",
        alertId, decision: text, ownerProven: true }, "merge");
      human.alert.status = "resolved";
      return { exit: 0, out: { ...base, allowed: true, text, auditId: entry.id, marker: `[mybuddy #${entry.id}]` } };
    }

    // Policy comes from the repository GitHub reports. --project is only an audit label.
    const pp = resolveProject(policy, { repo: facts.repo });
    const decision = decideMerge(facts, pp, { paused: s.paused, dryRun, human });
    const saw = `${facts.repo}#${facts.number} @ ${facts.headSha.slice(0, 7)} +${facts.additions}/-${facts.deletions}, checks ${facts.checks.passed}/${facts.checks.total}`;
    const rule = human ? `merge:human alert ${human.alert.id}` : `merge:${pp.merge}`;
    const auditContext = { threadId, project: label, saw, rule };
    const result = { mode: decision.mode, pr: { repo: facts.repo, number: facts.number, headSha: facts.headSha }, ...(note ? { note } : {}) };

    if (decision.allowed) {
      // Last look, inside the lock, for the same head: re-read what can change without moving it
      // (check runs and statuses for both modes, review threads for auto), then the PR metadata
      // and default branch in one request. Anything that no longer holds is a refusal.
      let moved: string[];
      try {
        const fresh = await refreshMutable(facts, { threads: !human }, gh);
        const again = decideMerge({ ...facts, ...fresh }, pp, { paused: s.paused, dryRun: isDryRun(policy, s), human });
        moved = again.reasons.map((r) => `changed before merge: ${r}`);
        moved.push(...(await revalidatePr(facts, gh)));
      } catch (error) {
        const reason = safeLabel(error);
        await auditError(auditContext, `revalidation failed: ${reason}`);
        throw new Error(`Could not revalidate the pull request: ${reason}`);
      }
      if (moved.length > 0) {
        const entry = await auditGate({ ...auditContext, did: `refused: ${moved.join("; ")}`, outcome: "refused" });
        return { exit: 2, out: { allowed: false, merged: false, reasons: moved, auditId: entry.id, ...result } };
      }
      // Durable intent first: the attempt is on disk (appended and fsynced by audit) before GitHub
      // is called. If it cannot be written, nothing is merged. An attempt with no completion entry
      // is how an interrupted merge is recognised later.
      let attempt: AuditEntry;
      try {
        attempt = await auditGate({ ...auditContext, did: "merge attempt", outcome: "asked" });
      } catch {
        throw new Error("Could not record the merge attempt; nothing was merged");
      }
      const { exitOk } = await mergePr(facts, pp.merge_method, gh);

      // The CLI's exit code does not say what happened (it can fail after merging), so read the PR back.
      let readback: MergeReadback | undefined;
      try {
        readback = await readOutcome(facts, gh);
      } catch {
        readback = undefined;
      }
      const link = `(attempt ${attempt.id})`;
      const text = "Shaun approved the merge. The pull request is merged.";
      const finish = async (outcome: AuditEntry["outcome"], did: string): Promise<AuditEntry | undefined> => {
        try {
          const proof = outcome === "done" && human ? { alertId: human.alert.id, decision: text, ownerProven: true } : {};
          return await auditGate({ ...auditContext, ...proof, did: `${did} ${link}`, outcome }, outcome === "done" && threadId ? "merge" : undefined);
        } catch {
          return undefined;
        }
      };
      const base = { allowed: true, reasons: [] as string[], attemptId: attempt.id, ...result };

      if (!readback) {
        const entry = await finish("error", "merge outcome unconfirmed");
        return { exit: 1, out: { ...base, merged: "unknown", alarm: "merge outcome unconfirmed", ...(entry ? { auditId: entry.id } : {}) } };
      }
      if (readback.state !== "MERGED") {
        const entry = await finish("error", exitOk ? "merge reported success but the pull request is not merged" : "merge failed");
        return { exit: 1, out: { ...base, allowed: false, merged: false, cliExit: exitOk ? "ok" : "nonzero", ...(entry ? { auditId: entry.id } : {}) } };
      }
      if (human) human.alert.status = "resolved";
      if (readback.baseRef !== facts.defaultBranch) {
        const entry = await finish("error", "merged but merged into unexpected base");
        return { exit: 1, out: { ...base, merged: true, alarm: "merged into unexpected base", ...(entry ? { auditId: entry.id } : {}) } };
      }
      const entry = await finish("done", `merged (${pp.merge_method})${exitOk ? "" : "; gh exited non-zero"}`);
      if (!entry) return { exit: 1, out: { ...base, merged: true, alarm: "completion not recorded" } };
      return {
        exit: 0,
        out: { ...base, merged: true, auditId: entry.id, ...(human ? { text } : {}), ...(threadId ? { marker: `[mybuddy #${entry.id}]` } : {}) },
      };
    }

    if (decision.mode === "auto" && decision.reasons.length === 1 && decision.reasons[0] === DRY_RUN_REASON) {
      const entry = await auditGate({ ...auditContext, did: "would have merged", outcome: "would" });
      return { exit: 0, out: { allowed: false, merged: false, dryRun: true, reasons: decision.reasons, auditId: entry.id, ...result } };
    }

    const entry = await auditGate({ ...auditContext, did: `refused: ${decision.reasons.join("; ")}`, outcome: "refused" });
    return { exit: 2, out: { allowed: false, merged: false, reasons: decision.reasons, auditId: entry.id, ...result } };
  });
}

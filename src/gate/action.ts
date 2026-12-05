import type { CommandResult } from "../cli";
import { verifyAlertCode } from "../core/alerts";
import { auditGate } from "../core/audit";
import { bumpAuto, humanSpoke } from "../core/counter";
import { isDryRun, resolveProject } from "../core/policy";
import { withState } from "../core/state";
import type { Mode, Policy } from "../core/types";

export type ActionKind = "approve" | "answer";

const CAPABILITY = { approve: "approve_work", answer: "answer_questions" } as const;
const RANK: Record<Mode, number> = { off: 0, ask: 1, auto: 2 };

export interface ActionInput {
  kind: ActionKind;
  thread: string;
  project: string;
  summary: string;
  /** A relayed Telegram decision. `code` is the alert code read from --code-file. */
  human?: { alertId: string; code: string; requestId?: string; decision?: string };
}

/**
 * Effective capability and cap for approve/answer.
 *
 * `--project` is caller-supplied and there is no trusted thread-to-project
 * binding, so it is an audit label and a way to TIGHTEN only: the result is the
 * more restrictive of `policy.defaults` and the named project's value
 * (off < ask < auto), and the smaller of the two caps. An unknown name uses the
 * defaults. A caller-supplied name can therefore never be more permissive than
 * the defaults.
 */
export function effectiveLimits(policy: Policy, project: string, kind: ActionKind): { mode: Mode; cap: number } {
  const capability = CAPABILITY[kind];
  const defaults = policy.defaults;
  const named = Object.hasOwn(policy.projects, project) ? resolveProject(policy, { project }) : defaults;
  return {
    mode: RANK[named[capability]] < RANK[defaults[capability]] ? named[capability] : defaults[capability],
    cap: Math.min(named.auto_cap, defaults.auto_cap),
  };
}

/**
 * Gate for reversible thread actions (a go-ahead or an answer). All state work
 * happens inside one withState call.
 */
export async function gateAction(policy: Policy, input: ActionInput): Promise<CommandResult> {
  const { kind, thread, project, summary } = input;
  const capability = CAPABILITY[kind];
  const { mode, cap } = effectiveLimits(policy, project, kind);
  const base = { threadId: thread, project, saw: summary };

  return withState(async (s) => {
    const refuse = async (rule: string, did: string, extra: object = {}): Promise<CommandResult> => {
      const entry = await auditGate({ ...base, did, rule, outcome: "refused" });
      return { exit: 2, out: { allowed: false, reason: did, auditId: entry.id, ...extra } };
    };

    if (s.paused) return refuse("paused", `refused ${kind}: supervisor is paused`);

    if (input.human) {
      const { alertId, code, requestId, decision } = input.human;
      const alert = Object.hasOwn(s.alerts, alertId) ? s.alerts[alertId] : undefined;
      // Proof is checked before the counter or the alert is touched. One reason for
      // every failure, so the response does not say which part was wrong.
      const proven =
        alert !== undefined &&
        alert.threadId === thread &&
        alert.action.type === kind &&
        (alert.action.type !== "answer" || (
          (requestId === undefined || alert.action.requestId === requestId) &&
          (decision === undefined || alert.recommendation === decision)
        )) &&
        verifyAlertCode(s, alertId, code);
      if (!alert || !proven) return refuse("human", `refused ${kind}: no valid alert proof for this thread`);

      humanSpoke(s, thread, new Date().toISOString());
      alert.status = "resolved";
      const entry = await auditGate({ ...base, did: `${kind} relayed for Shaun (alert ${alert.id})`, rule: `human:${alert.id}`, outcome: "done",
        ...(decision !== undefined ? { alertId, decision, ownerProven: true } : {}) }, kind);
      return {
        exit: 0,
        out: {
          allowed: true, human: true, marker: `[mybuddy #${entry.id}]`, auditId: entry.id,
          ...(alert.action.type === "answer" ? { requestId: alert.action.requestId } : {}),
        },
      };
    }

    if (mode === "off") return refuse(`${capability}=off`, `refused ${kind}: ${capability} is off`);
    if (mode === "ask") {
      const entry = await auditGate({ ...base, did: `${kind} needs Shaun's decision`, rule: `${capability}=ask`, outcome: "asked" });
      return { exit: 2, out: { allowed: false, ask: true, auditId: entry.id } };
    }
    if (isDryRun(policy, s)) {
      const entry = await auditGate({ ...base, did: `would have allowed ${kind}`, rule: `${capability}=auto dry-run`, outcome: "would" });
      return { exit: 0, out: { allowed: false, dryRun: true, auditId: entry.id } };
    }
    const bump = bumpAuto(s, thread, cap);
    if (!bump.allowed) {
      return refuse("auto_cap", `refused ${kind}: ${bump.count} automatic actions in this thread since Shaun last spoke (cap ${cap})`, { cap: true, count: bump.count });
    }
    const entry = await auditGate({ ...base, did: `allowed ${kind}`, rule: `${capability}=auto count ${bump.count}/${cap}`, outcome: "done" }, kind);
    return { exit: 0, out: { allowed: true, marker: `[mybuddy #${entry.id}]`, auditId: entry.id, count: bump.count } };
  });
}

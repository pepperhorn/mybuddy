import type { CommandResult } from "../cli";
import { audit } from "../core/audit";
import { bumpAuto, humanSpoke } from "../core/counter";
import { isDryRun, resolveProject } from "../core/policy";
import { withState } from "../core/state";
import type { Policy, ProjectPolicy } from "../core/types";

export type ActionKind = "approve" | "answer";

const CAPABILITY = { approve: "approve_work", answer: "answer_questions" } as const;

export interface ActionInput {
  kind: ActionKind;
  thread: string;
  project: string;
  summary: string;
  human?: { alertId: string };
}

/**
 * Gate for reversible thread actions (a go-ahead or an answer). All state work
 * happens inside one withState call.
 */
export async function gateAction(policy: Policy, input: ActionInput): Promise<CommandResult> {
  const { kind, thread, project, summary } = input;
  const capability = CAPABILITY[kind];
  const pp: ProjectPolicy = resolveProject(policy, { project });
  const base = { threadId: thread, project, saw: summary };

  return withState(async (s) => {
    const refuse = async (rule: string, did: string, extra: object = {}): Promise<CommandResult> => {
      const entry = await audit({ ...base, did, rule, outcome: "refused" });
      return { exit: 2, out: { allowed: false, reason: did, auditId: entry.id, ...extra } };
    };

    if (s.paused) return refuse("paused", `refused ${kind}: supervisor is paused`);

    if (input.human) {
      const alert = Object.hasOwn(s.alerts, input.human.alertId) ? s.alerts[input.human.alertId] : undefined;
      if (
        !alert || alert.status === "resolved" || alert.threadId !== thread || alert.action.type !== kind
      ) {
        return refuse("human", `refused ${kind}: no open ${kind} alert ${input.human.alertId} for this thread`);
      }
      humanSpoke(s, thread, new Date().toISOString());
      alert.status = "resolved";
      const entry = await audit({ ...base, did: `${kind} relayed for Shaun (alert ${alert.id})`, rule: `human:${alert.id}`, outcome: "done" });
      return { exit: 0, out: { allowed: true, human: true, marker: `[mybuddy #${entry.id}]`, auditId: entry.id } };
    }

    const mode = pp[capability];
    if (mode === "off") return refuse(`${capability}=off`, `refused ${kind}: ${capability} is off`);
    if (mode === "ask") {
      const entry = await audit({ ...base, did: `${kind} needs Shaun's decision`, rule: `${capability}=ask`, outcome: "asked" });
      return { exit: 2, out: { allowed: false, ask: true, auditId: entry.id } };
    }
    if (isDryRun(policy, s)) {
      const entry = await audit({ ...base, did: `would have allowed ${kind}`, rule: `${capability}=auto dry-run`, outcome: "would" });
      return { exit: 0, out: { allowed: false, dryRun: true, auditId: entry.id } };
    }
    const bump = bumpAuto(s, thread, pp.auto_cap);
    if (!bump.allowed) {
      return refuse("auto_cap", `refused ${kind}: ${bump.count} automatic actions in this thread since Shaun last spoke (cap ${pp.auto_cap})`, { cap: true, count: bump.count });
    }
    const entry = await audit({ ...base, did: `allowed ${kind}`, rule: `${capability}=auto count ${bump.count}/${pp.auto_cap}`, outcome: "done" });
    return { exit: 0, out: { allowed: true, marker: `[mybuddy #${entry.id}]`, auditId: entry.id, count: bump.count } };
  });
}

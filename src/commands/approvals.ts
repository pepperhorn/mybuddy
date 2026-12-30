import type { CommandResult } from "../cli";
import { readAudit } from "../core/audit";
import { readState } from "../core/state";
import type { AuditEntry, State } from "../core/types";
import { parseFlags } from "../gate/args";

export const approvalsNote = "Excludes merges approved directly in T3 threads or by free-text Telegram replies.";

function localDate(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

function isMergeAsk(alerts: State["alerts"], id: string): boolean {
  const alert = alerts[id];
  return alert !== undefined && (alert.kind === "merge" ||
    [alert.title, alert.ask].some((text) => typeof text === "string" && /\bmerg/i.test(text)));
}

function inboundApproval(entry: AuditEntry): string | undefined {
  if (entry.rule !== "inbound.relay" || entry.action !== "relay" || entry.did !== "relay owner recommendation" ||
      entry.ownerProven === false) return;
  // The Yes path has a fixed label. Older rows carry the alert ID only in saw.
  return entry.alertId ?? /^Telegram yes for #(a[0-9a-z]{3})$/.exec(entry.saw)?.[1];
}

export function countApprovals(audit: AuditEntry[], alerts: State["alerts"], days: number, now = new Date()) {
  const first = { policy: new Map<string, number>(), owner: new Map<string, number>() };
  const record = (type: keyof typeof first, key: string, at: string) => {
    const timestamp = Date.parse(at);
    const seen = first[type];
    if (timestamp < (seen.get(key) ?? Infinity)) seen.set(key, timestamp);
  };

  for (const entry of audit) {
    if (entry.outcome !== "done") continue;
    if (entry.origin === "inbound") {
      const alert = inboundApproval(entry);
      if (alert && isMergeAsk(alerts, alert)) record("owner", alert, entry.at);
      continue;
    }
    if (entry.origin !== "gate") continue;
    if (!entry.rule.startsWith("merge:")) {
      const alert = /^human:(a[0-9a-z]{3})$/.exec(entry.rule)?.[1];
      if (alert && isMergeAsk(alerts, alert)) record("owner", alert, entry.at);
      continue;
    }

    const merged = /^merged \((?:squash|merge|rebase)\)(?:; gh exited non-zero)? \(attempt [^)]+\)$/.test(entry.did);
    if (entry.rule.startsWith("merge:human")) {
      const mergeAlert = /^merge:human alert (a[0-9a-z]{3})$/.exec(entry.rule)?.[1];
      if (mergeAlert && (merged || entry.did === "relayed merge approval to the lead")) {
        record("owner", mergeAlert, entry.at);
      }
      continue;
    }
    if (!merged) continue;
    const pr = /^([a-z\d_.-]+\/[a-z\d_.-]+#[1-9]\d*) @ ([a-f\d]{7,40})(?: |$)/i.exec(entry.saw);
    if (pr) record("policy", `${pr[1].toLowerCase()}@${pr[2].toLowerCase()}`, entry.at);
  }

  const byDate = new Map(Array.from({ length: days }, (_, offset) => {
    const date = localDate(new Date(now.getFullYear(), now.getMonth(), now.getDate() - offset, 12));
    return [date, { date, total: 0, policy: 0, owner: 0 }];
  }));
  for (const type of ["policy", "owner"] as const) {
    for (const timestamp of first[type].values()) {
      const day = byDate.get(localDate(new Date(timestamp)));
      if (day) {
        day[type]++;
        day.total++;
      }
    }
  }
  return [...byDate.values()];
}

export async function run(args: string[]): Promise<CommandResult> {
  const usage = "Usage: buddy approvals [--days N] (N must be an integer from 1 to 90)";
  let days: string;
  try {
    days = parseFlags(args, { days: "string" }).days ?? "14";
  } catch {
    throw new Error(usage);
  }
  const count = Number(days);
  if (!/^\d+$/.test(days) || count < 1 || count > 90) throw new Error(usage);

  const audit = await readAudit();
  const { alerts } = await readState();
  return { exit: 0, out: { days: countApprovals(audit, alerts, count), note: approvalsNote } };
}

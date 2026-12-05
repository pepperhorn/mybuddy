import type { CommandResult } from "../cli";
import { readAudit } from "../core/audit";
import { parseFlags } from "../gate/args";

const ownerActions = new Set(["relay", "deny", "approve", "answer", "merge"]);

export async function run(args: string[]): Promise<CommandResult> {
  const { marker: rawMarker, thread: threadId } = parseFlags(args, { marker: "string", thread: "string" });
  if (!rawMarker || !threadId?.trim()) throw new Error("Usage: buddy verify --marker <marker> --thread <threadId>");

  const match = /^(?:#?([a-z0-9-]+)|\[mybuddy #([a-z0-9-]+)\])$/.exec(rawMarker);
  const marker = match?.[1] ?? match?.[2];
  if (!marker) throw new Error("Expected an audit ID, #<id> or [mybuddy #<id>] for --marker");

  const entry = (await readAudit()).find((row) => row.id === marker);
  const result = { marker, threadId, at: entry?.at ?? null };
  const refuse = (reason: string): CommandResult => ({ exit: 2, out: { verified: false, ...result, reason } });
  if (!entry) return refuse("Unknown audit ID");
  if (entry.threadId !== threadId) return refuse("Audit entry belongs to a different thread");
  if (entry.origin !== "inbound" && entry.origin !== "gate") return refuse("Audit entry is agent-origin");
  if (entry.outcome !== "done") return refuse(`Audit outcome is ${entry.outcome}, not done`);
  if (!entry.action || !ownerActions.has(entry.action)) return refuse("Audit entry is not an owner decision");
  if (entry.ownerProven === undefined) return refuse("Audit entry has no owner proof (ownerProven is missing)");
  if (entry.ownerProven !== true) return refuse("Audit entry is not owner-proven");

  return { exit: 0, out: { verified: true, ...result, alertId: entry.alertId, decision: entry.decision } };
}

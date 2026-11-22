import type { CommandResult } from "../cli";
import { audit, readAudit } from "../core/audit";
import { threadState } from "../core/counter";
import { withState } from "../core/state";
import type { AuditEntry } from "../core/types";

export function parseMarkers(raw: string): string[] {
  if (raw === "") return [];
  return raw.split(",").map((marker) => marker.trim()).filter(Boolean)
    .map((marker) => marker.replace(/^#/, "").slice(0, 64) || "missing");
}

// Earlier gate entries encode the action in did and rule.
function marksThreadAction(entry: AuditEntry, thread: string): boolean {
  if (entry.outcome !== "done" || entry.threadId !== thread) return false;
  if (entry.rule === "inbound.relay") return /^relay (owner message|denial)$/.test(entry.did);
  if (entry.rule === "sweep.relay") return entry.did === "relay merge confirmation";
  if (/^human:a[0-9a-z]{3}$/.test(entry.rule)) {
    return entry.did === `approve relayed for Shaun (alert ${entry.rule.slice(6)})` ||
      entry.did === `answer relayed for Shaun (alert ${entry.rule.slice(6)})`;
  }
  return (entry.did === "allowed approve" && /^approve_work=auto count \d+\/\d+$/.test(entry.rule)) ||
    (entry.did === "allowed answer" && /^answer_questions=auto count \d+\/\d+$/.test(entry.rule));
}

export async function reconcile(thread: string, markers: string[]): Promise<CommandResult> {
  if (markers.length === 0) return { exit: 0, out: { ok: true, thread, checked: 0 } };
  return withState(async (s) => {
    const known = new Set((await readAudit()).filter((e) => marksThreadAction(e, thread)).map((e) => e.id));
    const state = threadState(s, thread);
    const seen = new Set(state.reconciledMarkers ?? []);
    const unknown: string[] = [];
    for (const marker of markers) {
      if (!known.has(marker) || seen.has(marker)) {
        // Malformed markers came from thread text and may contain credentials.
        unknown.push(/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$|^[a-z]{1,20}$/.test(marker) ? marker : "invalid-marker");
      } else {
        seen.add(marker);
      }
    }
    // Commit consumption only for a clean batch. A failed batch has no checkpoint.
    if (unknown.length === 0) {
      state.reconciledMarkers = [...seen];
      return { exit: 0, out: { ok: true, thread, checked: markers.length } };
    }
    s.paused = true;
    const entry = await audit({
      threadId: thread,
      saw: `Invalid or reused [mybuddy] marker(s): ${unknown.join(", ")}`,
      did: "paused the supervisor",
      rule: "reconcile",
      outcome: "done",
    });
    return { exit: 2, out: { ok: false, unknown, paused: true, auditId: entry.id } };
  });
}

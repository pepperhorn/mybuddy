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

function marksThreadAction(entry: AuditEntry, thread: string): boolean {
  if (entry.outcome !== "done" || entry.threadId !== thread) return false;
  if (entry.origin === "gate") return entry.action === "approve" || entry.action === "answer" || entry.action === "merge";
  return entry.origin === "inbound" && (entry.action === "relay" || entry.action === "deny");
}

export async function reconcile(thread: string, markers: string[], position: number): Promise<CommandResult> {
  return withState(async (s) => {
    const known = new Set(markers.length === 0 ? [] :
      (await readAudit()).filter((e) => marksThreadAction(e, thread)).map((e) => e.id));
    const state = threadState(s, thread);
    const seen = new Set(state.reconciledMarkers ?? []);
    const legacyPosition = state.reconciledMarkers === undefined ? undefined : state.lastPosition;
    const reconciledPosition = state.reconciledPosition ?? legacyPosition ?? -1;
    const replayed = position <= reconciledPosition;
    const batch = new Set<string>();
    const unknown: string[] = [];
    for (const marker of markers) {
      // An old range may repeat consumed markers. A new range may only consume fresh ones.
      const outOfPosition = replayed ? !seen.has(marker) : seen.has(marker);
      if (!known.has(marker) || batch.has(marker) || outOfPosition) {
        // Malformed markers came from thread text and may contain credentials.
        unknown.push(/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$|^[a-z]{1,20}$/.test(marker) ? marker : "invalid-marker");
      }
      batch.add(marker);
    }
    // Commit consumption only for a clean batch. A failed batch has no checkpoint.
    if (unknown.length === 0) {
      if (!replayed) {
        state.reconciledMarkers = [...seen, ...batch];
        state.reconciledPosition = position;
      }
      return { exit: 0, out: { ok: true, thread, checked: markers.length, ...(replayed ? { replayed: true } : {}) } };
    }
    s.paused = true;
    const entry = await audit({
      threadId: thread,
      saw: `Invalid or reused [mybuddy] marker(s) in the batch through position ${position}: ${unknown.join(", ")}`,
      did: "paused the supervisor",
      rule: "reconcile",
      outcome: "done",
    });
    return { exit: 2, out: { ok: false, unknown, paused: true, auditId: entry.id } };
  });
}

export async function skipReconciliation(threadId: string, position: number): Promise<CommandResult> {
  return withState(async (s) => {
    const thread = threadState(s, threadId);
    const previous = thread.reconciledPosition ?? thread.lastPosition ?? -1;
    if (position < previous) {
      return { exit: 2, out: { reason: "Cannot move the reconciled position backward", reconciledPosition: previous } };
    }
    const entry = await audit({
      threadId,
      saw: `Operator reviewed thread activity through position ${position}`,
      did: `advanced reconciliation from ${previous} through ${position}`,
      rule: "reconcile.skip",
      outcome: "done",
    });
    thread.reconciledPosition = position;
    return { exit: 0, out: { threadId, reconciledPosition: position, paused: s.paused, auditId: entry.id } };
  });
}

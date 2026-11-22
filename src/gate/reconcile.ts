import type { CommandResult } from "../cli";
import { audit, readAudit } from "../core/audit";
import { withState } from "../core/state";

export function parseMarkers(raw: string): string[] {
  const ids = raw.split(",").map((m) => m.trim().replace(/^#/, "").slice(0, 64)).filter((m) => m !== "");
  return [...new Set(ids)];
}

/** Any `[mybuddy #id]` marker with no audit entry means a message went out unrecorded: pause. */
export async function reconcile(thread: string, markers: string[]): Promise<CommandResult> {
  const known = new Set((await readAudit()).map((e) => e.id));
  const unknown = markers.filter((m) => !known.has(m));
  if (unknown.length === 0) return { exit: 0, out: { ok: true, thread, checked: markers.length } };

  await withState((s) => {
    s.paused = true;
  });
  const entry = await audit({
    threadId: thread,
    saw: `[mybuddy] marker(s) with no audit entry: ${unknown.join(", ")}`,
    did: "paused the supervisor",
    rule: "reconcile",
    outcome: "done",
  });
  return { exit: 2, out: { ok: false, unknown, paused: true, auditId: entry.id } };
}

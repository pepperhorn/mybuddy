import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";
import { open } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import { readOptionalFile, stateDirectory, withFileLock } from "./storage";
import type { AuditAction, AuditEntry } from "./types";

const schema = z.object({
  id: z.string().min(1),
  at: z.iso.datetime(),
  threadId: z.string().min(1).optional(),
  project: z.string().min(1).optional(),
  saw: z.string().min(1),
  did: z.string().min(1),
  rule: z.string().min(1),
  origin: z.enum(["gate", "inbound", "agent"]).default("agent"),
  action: z.enum(["merge", "approve", "answer", "relay", "deny"]).optional(),
  alertId: z.string().regex(/^a[0-9a-z]{3}$/).optional(),
  decision: z.string().min(1).optional(),
  ownerProven: z.boolean().optional(),
  alertClosure: z.object({ id: z.string().regex(/^a[0-9a-z]{3}$/), edited: z.boolean() }).optional(),
  outcome: z.enum(["done", "would", "refused", "asked", "error"]),
});

type RelayDetails = Pick<AuditEntry, "alertId" | "decision" | "ownerProven">;
export type AuditDecision = Omit<AuditEntry, "id" | "at" | "origin" | "action" | "alertClosure" | keyof RelayDetails>;

const approvalDecision = new AsyncLocalStorage<{ threadId: string; alertId: string; decision: string }>();

// Keep the decision on the gate's authorising entry, without creating a second marker.
export function withApprovalDecision<T>(threadId: string, alertId: string, decision: string, run: () => Promise<T>): Promise<T> {
  return approvalDecision.run({ threadId, alertId, decision }, run);
}

export function audit(e: AuditDecision): Promise<AuditEntry> {
  return append(e, "agent");
}

export function auditAlertClosure(e: AuditDecision, closure: NonNullable<AuditEntry["alertClosure"]>): Promise<AuditEntry> {
  return append({ ...e, alertClosure: closure }, "agent");
}

export function auditGate(e: AuditDecision, action?: Extract<AuditAction, "merge" | "approve" | "answer">): Promise<AuditEntry> {
  const relay = approvalDecision.getStore();
  if (relay && action === "approve" && e.outcome === "done" &&
      e.threadId === relay.threadId && e.rule === `human:${relay.alertId}`) {
    return append({ ...e, alertId: relay.alertId, decision: relay.decision, ownerProven: true }, "gate", action);
  }
  return append(e, "gate", action);
}

export function auditInbound(e: AuditDecision & RelayDetails, action?: Extract<AuditAction, "relay" | "deny">): Promise<AuditEntry> {
  return append(e, "inbound", action);
}

async function append(
  e: AuditDecision & RelayDetails & Pick<AuditEntry, "alertClosure">,
  origin: AuditEntry["origin"],
  action?: AuditAction,
): Promise<AuditEntry> {
  const entry = schema.parse({ ...e, id: randomUUID(), at: new Date().toISOString(), origin, action });
  const dir = stateDirectory();
  await withFileLock(dir, "audit.lock", async () => {
    const file = await open(join(dir, "audit.jsonl"), "a+", 0o600);
    try {
      const { size } = await file.stat();
      if (size > 0) {
        const lastByte = Buffer.alloc(1);
        await file.read(lastByte, 0, 1, size - 1);
        if (lastByte[0] !== 10) throw new Error("Incomplete last line in audit.jsonl");
      }
      await file.appendFile(JSON.stringify(entry) + "\n", "utf8");
      await file.sync();
    } finally {
      await file.close();
    }
  });
  return entry;
}

export async function readAudit(): Promise<AuditEntry[]> {
  const dir = stateDirectory();
  return withFileLock(dir, "audit.lock", async () => {
    const raw = await readOptionalFile(join(dir, "audit.jsonl"));
    if (!raw) return [];
    if (!raw.endsWith("\n")) throw new Error("Incomplete last line in audit.jsonl");
    return raw.slice(0, -1).split("\n").map((line, index) => {
      try {
        return schema.parse(JSON.parse(line));
      } catch {
        throw new Error(`Invalid audit.jsonl line ${index + 1}`);
      }
    });
  });
}

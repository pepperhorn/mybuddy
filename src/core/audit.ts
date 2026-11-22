import { randomUUID } from "node:crypto";
import { open } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import { readOptionalFile, stateDirectory, withFileLock } from "./storage";
import type { AuditEntry } from "./types";

const schema = z.object({
  id: z.string().min(1),
  at: z.iso.datetime(),
  threadId: z.string().min(1).optional(),
  project: z.string().min(1).optional(),
  saw: z.string().min(1),
  did: z.string().min(1),
  rule: z.string().min(1),
  outcome: z.enum(["done", "would", "refused", "asked", "error"]),
});

export async function audit(e: Omit<AuditEntry, "id" | "at">): Promise<AuditEntry> {
  const entry = schema.parse({ ...e, id: randomUUID(), at: new Date().toISOString() });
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

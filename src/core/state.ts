import { randomUUID } from "node:crypto";
import { open, rename, unlink } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import { readOptionalFile, stateDirectory, withFileLock } from "./storage";
import { alertCloseReasons, type State } from "./types";

const alertId = z.string().regex(/^a[0-9a-z]{3}$/);
const alert = z.looseObject({
  id: alertId,
  threadId: z.string(),
  project: z.string(),
  kind: z.enum(["question", "approval", "merge", "attention"]),
  action: z.discriminatedUnion("type", [
    z.looseObject({ type: z.literal("merge"), prUrl: z.string(), headSha: z.string() }),
    z.looseObject({ type: z.literal("approve") }),
    z.looseObject({ type: z.literal("answer"), requestId: z.string() }),
    z.looseObject({ type: z.literal("none") }),
  ]),
  fingerprint: z.string(),
  codeHash: z.string().regex(/^[0-9a-f]{64}$/),
  telegramMessageId: z.int().optional(),
  telegramClosureText: z.boolean().optional(),
  sentAt: z.string(),
  remindedAt: z.string().optional(),
  status: z.enum(["open", "resolved", "snoozed"]),
  snoozeUntil: z.string().optional(),
  resolvedAt: z.iso.datetime().optional(),
  resolvedReason: z.enum(alertCloseReasons).optional(),
});

const thread = z.looseObject({
  lastPosition: z.int().nonnegative().optional(),
  autoCount: z.int().nonnegative(),
  lastHumanAt: z.string().optional(),
});

function recordEntries(value: unknown): [string, unknown][] | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  // Validate every own key, including __proto__, which a Zod record skips.
  return Object.entries(value);
}

const urgentTextCache = z.array(z.strictObject({
  hash: z.string().regex(/^[0-9a-f]{64}$/),
  sentAt: z.iso.datetime(),
  suppressed: z.int().nonnegative(),
})).max(20).optional();

const schema = z.looseObject({
  paused: z.boolean(),
  dryRunOverride: z.boolean().optional(),
  threads: z.preprocess(recordEntries, z.array(z.tuple([z.string(), thread]))),
  alerts: z.preprocess(recordEntries, z.array(z.tuple([alertId, alert]))),
  heldAlerts: z.array(alertId),
  recentUrgentTexts: urgentTextCache,
}).refine((s) => s.alerts.every(([id, entry]) => id === entry.id), {
  message: "Alert keys must match their ids",
  path: ["alerts"],
});

function validateState(data: unknown): asserts data is State {
  const result = schema.safeParse(data);
  if (!result.success) {
    const field = result.error.issues[0]?.path.join(".");
    throw new Error(field ? `Invalid state.json field "${field}"` : "Invalid state.json");
  }
}

async function readStateAt(path: string): Promise<State> {
  const raw = await readOptionalFile(path);
  if (raw === undefined) {
    return { paused: false, threads: Object.create(null), alerts: Object.create(null), heldAlerts: [] };
  }
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    throw new Error("Invalid JSON in state.json");
  }
  if (data && typeof data === "object" && "recentUrgentTexts" in data &&
    !urgentTextCache.safeParse(data.recentUrgentTexts).success) {
    delete data.recentUrgentTexts;
  }
  validateState(data);
  Object.setPrototypeOf(data.threads, null);
  Object.setPrototypeOf(data.alerts, null);
  for (const thread of Object.values(data.threads)) {
    // Older versions initialized the disposition checkpoint to zero before reconciling.
    if (thread.lastPosition === 0 && thread.reconciledPosition === undefined) {
      delete thread.lastPosition;
    }
  }
  return data;
}

export async function readState(): Promise<State> {
  return readStateAt(join(stateDirectory(), "state.json"));
}

export async function withState<T>(fn: (s: State) => T | Promise<T>): Promise<T> {
  const dir = stateDirectory();
  const path = join(dir, "state.json");
  return withFileLock(dir, "state.lock", async () => {
    const state = await readStateAt(path);
    const result = await fn(state);
    const json = JSON.stringify(state);
    validateState(JSON.parse(json));

    const tempPath = join(dir, `.state-${randomUUID()}.tmp`);
    const file = await open(tempPath, "wx", 0o600);
    let committed = false;
    try {
      try {
        await file.writeFile(json + "\n", "utf8");
        await file.sync();
      } finally {
        await file.close();
      }
      await rename(tempPath, path);
      committed = true;
    } finally {
      if (!committed) await unlink(tempPath);
    }
    return result;
  });
}

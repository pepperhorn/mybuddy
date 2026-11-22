import { createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import type { Alert, State } from "./types";

const ID_COUNT = 36 ** 3;

function alertId(s: State): string {
  const start = randomInt(ID_COUNT);
  for (let offset = 0; offset < ID_COUNT; offset++) {
    const suffix = ((start + offset) % ID_COUNT).toString(36).padStart(3, "0");
    const id = `a${suffix}`;
    if (!Object.hasOwn(s.alerts, id)) return id;
  }
  throw new Error("Alert id space exhausted");
}

function hash(code: string): Buffer {
  return createHash("sha256").update(code, "utf8").digest();
}

export function createAlert(
  s: State,
  a: Omit<Alert, "id" | "codeHash" | "sentAt" | "status">,
): { alert: Alert; code: string } {
  const code = randomBytes(16).toString("hex");
  const alert: Alert = {
    id: alertId(s),
    threadId: a.threadId,
    project: a.project,
    kind: a.kind,
    action: a.action,
    fingerprint: a.fingerprint,
    codeHash: hash(code).toString("hex"),
    sentAt: new Date().toISOString(),
    status: "open",
  };
  if (a.telegramMessageId !== undefined) alert.telegramMessageId = a.telegramMessageId;
  if (a.remindedAt !== undefined) alert.remindedAt = a.remindedAt;
  if (a.snoozeUntil !== undefined) alert.snoozeUntil = a.snoozeUntil;
  s.alerts[alert.id] = alert;
  return { alert, code };
}

export function findOpenByFingerprint(s: State, fingerprint: string): Alert | undefined {
  return Object.values(s.alerts).find((a) => a.status === "open" && a.fingerprint === fingerprint);
}

export function verifyAlertCode(s: State, alertId: string, code: string): boolean {
  if (!Object.hasOwn(s.alerts, alertId)) return false;
  const alert = s.alerts[alertId];
  if (alert.status === "resolved") return false;
  const storedHash = Buffer.from(alert.codeHash, "hex");
  const suppliedHash = hash(code);
  return storedHash.length === suppliedHash.length && timingSafeEqual(storedHash, suppliedHash);
}

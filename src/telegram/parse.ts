import { createHash } from "node:crypto";
import { z } from "zod";
import { verifyAlertCode } from "../core/alerts";
import type { State } from "../core/types";
import { readTelegramConfig } from "./client";
import { batchHeading } from "./text";

export type Parsed = {
  fromUserId: number;
  text: string;
  alertId?: string;
  code?: string;
  verb: "yes" | "no" | "snooze" | "relay" | "status" | "pause" | "resume" |
    "dryrun_on" | "dryrun_off" | "unknown";
  snoozeMinutes?: number;
};

export class NotFromOwner extends Error {
  constructor() {
    super("NotFromOwner");
    this.name = "NotFromOwner";
  }
}

const ownerMessage = z.object({
  message: z.looseObject({
    from: z.object({ id: z.int().positive() }),
    chat: z.object({ id: z.int() }),
    text: z.string().optional(),
    reply_to_message: z.unknown().optional(),
  }),
});
const repliedMessage = z.object({
  from: z.object({ is_bot: z.literal(true) }),
  text: z.string(),
  message_id: z.int().positive(),
});
const typedId = /^#(a[0-9a-z]{3})(?=\s|$)\s*/i;
const commandPrefix = /^#(a[0-9a-z]{2,3})\s+(?=\/)/i;
const headerId = /^#(a[0-9a-z]{3})(?=\s|$)/;
const reference = /(?:^|\n)ref: ([a-f0-9]{32})$/;
export const statusThread = "mybuddy:status";

const callbackIdSchema = z.object({ id: z.string().min(1) });
const callbackSchema = z.object({
  from: z.object({ id: z.int().positive() }),
  message: repliedMessage.extend({
    chat: z.object({ id: z.int() }),
    date: z.int().positive().optional(),
  }).optional(),
  data: z.enum(["y", "n"]),
});

export type CallbackUpdate = { id?: string; query: unknown };

export function readCallback(update: unknown): CallbackUpdate | undefined {
  if (!update || typeof update !== "object" || !("callback_query" in update)) return undefined;
  const query = update.callback_query;
  return { id: callbackIdSchema.safeParse(query).data?.id, query };
}

export function parseCallback(callback: CallbackUpdate, s: State): Parsed | "Ignored" | "Already handled" {
  const parsed = callbackSchema.safeParse(callback.query);
  if (!callback.id || !parsed.success) return "Ignored";
  const { from, message, data } = parsed.data;
  if (!message) return "Already handled";
  const config = readTelegramConfig();
  if (from.id !== config.user_id || message.chat.id !== config.chat_id) return "Ignored";

  const context = alertContext(s, message, undefined);
  if (!context) return "Already handled";
  const alert = s.alerts[context.alertId];
  if (alert.status !== "open" || alert.threadId === statusThread ||
      Object.values(s.alerts).some((a) => a.id !== alert.id && a.telegramMessageId === message.message_id)) {
    return "Already handled";
  }
  // Owner-only messages carry no code. Inbound refuses all decisions on them.
  if (alert.ownerOnly !== true && (!context.code || !verifyAlertCode(s, context.alertId, context.code))) return "Ignored";

  return { fromUserId: from.id, text: data, verb: data === "y" ? "yes" : "no", ...context };
}

export function redactCode(text: string, state: State, quoted?: string): string {
  if (quoted) text = text.replaceAll(quoted, "[redacted]");
  const hashes = new Set(Object.values(state.alerts).map((a) => a.codeHash));
  for (const [, candidate] of text.matchAll(/(?=([0-9a-f]{32}))/gi)) {
    const hash = createHash("sha256").update(candidate.toLowerCase()).digest("hex");
    if (hashes.has(hash)) text = text.replaceAll(candidate, "[redacted]");
  }
  return text;
}

function command(text: string): Parsed["verb"] {
  const normalized = text.trim().replace(/\s+/gu, " ").replace(/^(\/\w+)@\w+(?= |$)/, "$1").toLowerCase();
  switch (normalized) {
    case "/status": return "status";
    case "/pause": return "pause";
    case "/resume": return "resume";
    case "/dryrun on": return "dryrun_on";
    case "/dryrun off": return "dryrun_off";
    default: return "unknown";
  }
}

export function parseUpdate(update: unknown, s: State): Parsed {
  const parsed = ownerMessage.safeParse(update);
  if (!parsed.success) throw new NotFromOwner();
  const message = parsed.data.message;
  const { from, chat, reply_to_message } = message;
  const config = readTelegramConfig();
  if (from.id !== config.user_id || chat.id !== config.chat_id) throw new NotFromOwner();
  const text = (message.text ?? "").trim();
  const unknown: Parsed = { fromUserId: from.id, text, verb: "unknown" };
  if (Object.keys(message).some((key) => key.startsWith("forward_from") ||
      key === "forward_origin" || key === "forward_date" || key === "via_bot")) return unknown;

  const prefix = typedId.exec(text);
  const commandId = commandPrefix.exec(text);
  const instruction = text.slice((commandId ?? prefix)?.[0].length ?? 0);
  const explicitId = (commandId ?? prefix)?.[1].toLowerCase();
  if (instruction.startsWith("/")) {
    const verb = command(instruction);
    if (verb === "unknown") return unknown;
    const proof = reply_to_message === undefined ? undefined : alertContext(s, reply_to_message, explicitId);
    return { fromUserId: from.id, text: instruction, verb, ...proof };
  }
  if (!instruction) return unknown;
  const context = alertContext(s, reply_to_message, explicitId);
  if (!context) return unknown;

  const action = instruction.toLowerCase();
  const result = { fromUserId: from.id, text: instruction, ...context };
  if (/^(?:y|yes|approve|merge|ok|👍[\u{1F3FB}-\u{1F3FF}]?[\uFE0E\uFE0F]?)$/u.test(action)) return { ...result, verb: "yes" };
  if (/^(?:n|no|deny|👎[\u{1F3FB}-\u{1F3FF}]?[\uFE0E\uFE0F]?)$/u.test(action)) return { ...result, verb: "no" };
  const duration = /^snooze\s+(\d+)([hm])$/.exec(action);
  if (duration) {
    const snoozeMinutes = Number(duration[1]) * (duration[2] === "h" ? 60 : 1);
    if (Number.isSafeInteger(snoozeMinutes) && snoozeMinutes > 0 && snoozeMinutes <= 100_000_000) {
      return { ...result, verb: "snooze", snoozeMinutes };
    }
  }
  return { ...result, verb: "relay" };
}

function alertContext(s: State, reply_to_message: unknown, explicitId: string | undefined) {
  let alertId = explicitId;
  let repliedText: string | undefined;
  let repliedId: number | undefined;

  if (reply_to_message !== undefined) {
    const original = repliedMessage.safeParse(reply_to_message);
    if (!original.success) return undefined;
    const { text: body, message_id } = original.data;
    repliedId = message_id;
    if (body.startsWith(batchHeading + "\n\n")) {
      if (!explicitId) return undefined;
      const block = body.split("\n\n").slice(1).find((part) => headerId.exec(part)?.[1] === explicitId);
      if (!block) return undefined;
      repliedText = block;
    } else {
      alertId = headerId.exec(body)?.[1];
      if (explicitId && alertId !== explicitId) return undefined;
      repliedText = body;
    }
  }
  if (!alertId) return undefined;
  const alert = s.alerts[alertId];
  if (!alert || alert.status === "resolved" || s.heldAlerts.includes(alertId)) return undefined;
  if (repliedId !== undefined && alert.telegramMessageId !== repliedId) return undefined;

  const code = repliedText === undefined ? undefined : reference.exec(repliedText)?.[1];
  return { alertId, ...(code === undefined ? {} : { code }) };
}

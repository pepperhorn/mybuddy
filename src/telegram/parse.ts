import { z } from "zod";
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
const typedId = /^#?(a[0-9a-z]{3})(?=\s|$)\s*/i;
const commandPrefix = /^#?a[0-9a-z]{2,3}\s+(?=\/)/i;
const headerId = /^#(a[0-9a-z]{3})(?=\s|$)/;
const reference = /(?:^|\n)ref: ([a-f0-9]{32})$/;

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

  const commandText = text.replace(commandPrefix, "");
  if (commandText.startsWith("/")) {
    const verb = command(commandText);
    return verb === "unknown" ? unknown : { fromUserId: from.id, text: commandText, verb };
  }

  const prefix = typedId.exec(text);
  const instruction = prefix ? text.slice(prefix[0].length) : text;
  if (!instruction) return unknown;

  const explicitId = prefix?.[1].toLowerCase();
  let alertId = explicitId;
  let repliedText: string | undefined;
  let repliedId: number | undefined;

  if (reply_to_message !== undefined) {
    const original = repliedMessage.safeParse(reply_to_message);
    if (!original.success) return unknown;
    const { text: body, message_id } = original.data;
    repliedId = message_id;
    if (body.startsWith(batchHeading + "\n\n")) {
      if (!explicitId) return unknown;
      const block = body.split("\n\n").slice(1).find((part) => headerId.exec(part)?.[1] === explicitId);
      if (!block) return unknown;
      repliedText = block;
    } else {
      alertId = headerId.exec(body)?.[1];
      if (explicitId && alertId !== explicitId) return unknown;
      repliedText = body;
    }
  }
  if (!alertId) return unknown;
  const alert = s.alerts[alertId];
  if (!alert || alert.status === "resolved" || s.heldAlerts.includes(alertId)) return unknown;
  if (repliedId !== undefined && alert.telegramMessageId !== repliedId) return unknown;

  const code = repliedText === undefined ? undefined : reference.exec(repliedText)?.[1];
  const action = instruction.toLowerCase();
  const result = { fromUserId: from.id, text: instruction, alertId, ...(code === undefined ? {} : { code }) };
  if (/^(y|yes|approve|merge|ok)$/.test(action)) return { ...result, verb: "yes" };
  if (/^(n|no|deny)$/.test(action)) return { ...result, verb: "no" };
  const duration = /^snooze\s+(\d+)([hm])$/.exec(action);
  if (duration) {
    const snoozeMinutes = Number(duration[1]) * (duration[2] === "h" ? 60 : 1);
    if (Number.isSafeInteger(snoozeMinutes) && snoozeMinutes > 0 && snoozeMinutes <= 100_000_000) {
      return { ...result, verb: "snooze", snoozeMinutes };
    }
  }
  return { ...result, verb: "relay" };
}

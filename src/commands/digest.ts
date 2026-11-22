import type { CommandResult } from "../cli";
import { readAudit } from "../core/audit";
import { withState } from "../core/state";
import type { State } from "../core/types";
import { sendMessage, TELEGRAM_TEXT_LIMIT, type SendMessage } from "../telegram/client";
import { singleLine } from "../telegram/text";

export async function run(args: string[], send: SendMessage = sendMessage): Promise<CommandResult> {
  if (args.length !== 0) throw new Error("Usage: digest");
  return withState(async (s: State & { digestThroughAuditId?: string }) => {
    const entries = await readAudit();
    const start = entries.findIndex((e) => e.id === s.digestThroughAuditId) + 1;
    let message = "Mybuddy dry-run digest";
    let lastId: string | undefined;
    let count = 0;

    for (const entry of entries.slice(start)) {
      if (entry.outcome !== "would") continue;
      const context = [entry.project, entry.threadId].filter(Boolean).join(" / ");
      const bullet = singleLine(
        `${entry.at} ${context ? context + " — " : ""}${entry.did} (${entry.rule}). ${entry.saw}`, 650,
      );
      const candidate = message + "\n• " + bullet;
      if (candidate.length > TELEGRAM_TEXT_LIMIT) break;
      message = candidate;
      lastId = entry.id;
      count++;
    }
    if (!lastId) return { exit: 0, out: { sent: false, count: 0 } };
    const { messageId } = await send(message);
    s.digestThroughAuditId = lastId;
    return { exit: 0, out: { sent: true, count, messageId } };
  });
}

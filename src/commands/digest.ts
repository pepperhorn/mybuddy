import type { CommandResult } from "../cli";
import { readAudit } from "../core/audit";
import { withState } from "../core/state";
import type { State } from "../core/types";
import { sendMessage, TELEGRAM_TEXT_LIMIT, type SendMessage } from "../telegram/client";
import { singleLine } from "../telegram/text";

export async function run(args: string[], send: SendMessage = sendMessage): Promise<CommandResult> {
  if (args.length !== 0) throw new Error("Usage: digest");
  return withState(async (s: State & { digestThroughAuditId?: string }) => {
    const audit = await readAudit();
    const start = audit.findIndex((entry) => entry.id === s.digestThroughAuditId) + 1;
    const entries = audit.slice(start).filter((entry) => entry.outcome === "would");
    const last = entries.at(-1);
    if (!last) return { exit: 0, out: { sent: false, count: 0 } };

    const lines = ["Mybuddy dry-run digest"];
    let length = lines[0].length;

    for (const entry of entries) {
      const context = [entry.project, entry.threadId].filter(Boolean).join(" / ");
      const line = "• " + singleLine(
        `${entry.at} ${context ? context + " — " : ""}${entry.did} (${entry.rule}). ${entry.saw}`, 200,
      );
      if (length + 1 + line.length > TELEGRAM_TEXT_LIMIT) break;
      lines.push(line);
      length += 1 + line.length;
    }
    let omitted = entries.length - (lines.length - 1);
    if (omitted > 0) {
      while (length + 1 + `…and ${omitted} more`.length > TELEGRAM_TEXT_LIMIT) {
        length -= 1 + lines.pop()!.length;
        omitted++;
      }
      lines.push(`…and ${omitted} more`);
    }

    const { messageId } = await send(lines.join("\n"));
    s.digestThroughAuditId = last.id;
    return { exit: 0, out: { sent: true, count: entries.length, messageId } };
  });
}

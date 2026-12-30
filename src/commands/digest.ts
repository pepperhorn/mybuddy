import type { CommandResult } from "../cli";
import { readAudit } from "../core/audit";
import { withState } from "../core/state";
import { alertCloseLabels, type AuditEntry, type State } from "../core/types";
import { sendMessage, TELEGRAM_TEXT_LIMIT, type SendMessage } from "../telegram/client";
import { redactCode } from "../telegram/parse";
import { singleLine } from "../telegram/text";
import { approvalsNote, countApprovals } from "./approvals";

const closureLimit = 20;

function safeText(text: string, s: State): string {
  return redactCode(text.replace(/[0-9a-f]{64,}/gi, "[redacted]"), s);
}

function sweepClosures(audit: AuditEntry[], start: number, s: State) {
  const legacyResults = new Set<string>();
  const edits = new Map<string, NonNullable<AuditEntry["alertClosure"]>>();
  for (const entry of audit) {
    if (entry.origin !== "agent" || entry.outcome !== "done" || !entry.alertClosure) continue;
    if (entry.rule === "telegram.alert.close") legacyResults.add(entry.alertClosure.id);
    if (entry.rule === "telegram.alert.close.edit") edits.set(entry.saw, entry.alertClosure);
  }
  const seen = new Set<string>();
  const lines: string[] = [];
  let count = 0;
  for (const [index, entry] of audit.entries()) {
    if (entry.rule !== "telegram.alert.close" || entry.origin !== "agent" || entry.outcome !== "done") continue;
    const id = entry.alertClosure?.id ?? /^Telegram alert #(a[0-9a-z]{3}) /.exec(entry.saw)?.[1];
    if (!id || seen.has(id)) continue;
    const alert = s.alerts[id];
    if (!alert?.resolvedReason || alert.status !== "resolved" ||
        entry.threadId !== alert.threadId || entry.project !== alert.project ||
        entry.saw !== `Telegram alert #${id} (${alert.kind})` ||
        entry.did !== `Resolved alert: ${alert.resolvedReason}`) continue;
    // A failed state commit can leave an audit row behind. Only use the row the state committed.
    const committed = "closureAuditId" in alert ? alert.closureAuditId === entry.id :
      entry.alertClosure !== undefined || !legacyResults.has(id);
    if (!committed) continue;
    seen.add(id);
    if (index < start) continue;
    if (++count > closureLimit) continue;

    const title = "title" in alert && typeof alert.title === "string" ? alert.title : "Untitled alert";
    const result = edits.get(entry.id);
    const edited = result?.id === id ? result.edited : entry.alertClosure?.edited;
    const edit = edited === undefined ? "edit status unknown" : edited ? "edited" : "not edited";
    // Cap closure row widths. Dry-run decisions use whatever space is left.
    const project = singleLine(safeText(alert.project, s), 44);
    const name = singleLine(safeText(title, s), 70);
    lines.push(`• #${id} · ${project} · "${name}" · ${alertCloseLabels[alert.resolvedReason]} · Telegram ${edit}`);
  }
  return { lines, count };
}

export async function run(args: string[], send: SendMessage = sendMessage): Promise<CommandResult> {
  if (args.length !== 0) throw new Error("Usage: digest");
  return withState(async (s: State & { digestThroughAuditId?: string }) => {
    const audit = await readAudit();
    const start = audit.findIndex((entry) => entry.id === s.digestThroughAuditId) + 1;
    const entries = audit.slice(start).filter((entry) => entry.outcome === "would");
    const closures = sweepClosures(audit, start, s);
    const count = entries.length + closures.count;
    if (!count) return { exit: 0, out: { sent: false, count: 0 } };

    const lines = [closures.count ? "Mybuddy digest" : "Mybuddy dry-run digest"];
    const [today, yesterday] = countApprovals(audit, s.alerts, 2);
    lines.push(
      `Merge green lights — today so far: ${today.total} (${today.policy} by policy, ${today.owner} approved by you); yesterday: ${yesterday.total}`,
      approvalsNote,
    );
    if (closures.count) {
      lines.push("", "Alerts closed by the sweep", ...closures.lines);
      if (closures.count > closureLimit) lines.push(`…and ${closures.count - closureLimit} more`);
      if (entries.length) lines.push("", "Dry-run decisions");
    }
    const decisionStart = lines.length;
    let length = lines.join("\n").length;

    for (const entry of entries) {
      const context = [entry.project, entry.threadId].filter(Boolean).join(" / ");
      const line = "• " + singleLine(
        safeText(`${entry.at} ${context ? context + " — " : ""}${entry.did} (${entry.rule}). ${entry.saw}`, s), 200,
      );
      if (length + 1 + line.length > TELEGRAM_TEXT_LIMIT) break;
      lines.push(line);
      length += 1 + line.length;
    }
    let omitted = entries.length - (lines.length - decisionStart);
    if (omitted > 0) {
      while (length + 1 + `…and ${omitted} more`.length > TELEGRAM_TEXT_LIMIT) {
        length -= 1 + lines.pop()!.length;
        omitted++;
      }
      lines.push(`…and ${omitted} more`);
    }

    const { messageId } = await send(lines.join("\n"));
    s.digestThroughAuditId = audit.at(-1)!.id;
    return { exit: 0, out: { sent: true, count, messageId } };
  });
}

import { createHash, randomBytes } from "node:crypto";
import { parseArgs } from "node:util";
import { z } from "zod";
import type { CommandResult } from "../cli";
import { createAlert } from "../core/alerts";
import { audit, type AuditDecision } from "../core/audit";
import { inQuietHours, loadPolicy } from "../core/policy";
import { withState } from "../core/state";
import type { Alert, AlertAction, Policy, State } from "../core/types";
import { removeKeyboard, sendMessage, TELEGRAM_TEXT_LIMIT, type AlertButton, type RemoveKeyboard, type SendMessage } from "../telegram/client";
import { redactCode, statusThread } from "../telegram/parse";
import { batchHeading, ownerOnlyNotice, singleLine } from "../telegram/text";

const fields = z.object({
  thread: z.string().trim().min(1),
  project: z.string().trim().min(1),
  title: z.string().trim().min(1),
  kind: z.enum(["question", "approval", "merge", "attention"]),
  ask: z.string().trim().min(1),
  recommend: z.string().optional(),
  fingerprint: z.string().trim().min(1),
  action: z.enum(["none", "merge", "approve", "answer"]).default("none"),
  pr: z.string().trim().min(1).optional(),
  head: z.string().trim().min(1).optional(),
  request: z.string().trim().min(1).optional(),
  urgent: z.boolean().optional(),
  "owner-only": z.boolean().optional(),
});
type Fields = z.infer<typeof fields>;
const MAX_QUESTION_RECOMMENDATION = 1500;
const displayFields = z.object({ title: z.string(), ask: z.string(), recommend: z.string().optional() });

function actionFrom({ action, pr, head, request }: Fields): AlertAction {
  if (action === "merge" && pr && head && request === undefined) {
    return { type: "merge", prUrl: pr, headSha: head };
  }
  if (action === "answer" && request && pr === undefined && head === undefined) {
    return { type: "answer", requestId: request };
  }
  if ((action === "approve" || action === "none") &&
      pr === undefined && head === undefined && request === undefined) return { type: action };
  throw new Error("Expected --action merge with --pr and --head, answer with --request, approve, or none");
}

function alertText(alert: Alert, code: string, batch = false): string {
  const display = displayFields.safeParse(alert);
  if (!display.success) throw new Error("Missing display fields for Telegram alert");
  const { title, ask, recommend } = display.data;
  const recommendation = alert.recommendation ?? singleLine(recommend ?? "", 240);
  const prefix = batch ? `#${alert.id} ` : "";
  const reply = (alert.kind === "question" || alert.action.type === "answer") && !recommendation
    ? `Reply with the answer in words${batch ? `, starting with #${alert.id}` : ""}.`
    : `Reply: ${prefix}y / n / or text to send to the thread`;
  return [
    `#${alert.id} · ${singleLine(alert.project, 100)} · "${singleLine(title, 160)}"`,
    singleLine(ask, 850),
    ...(recommendation ? [`Recommend: ${recommendation}`] : []),
    ...(alert.ownerOnly === true ? [ownerOnlyNotice] : [reply, `ref: ${code}`]),
  ].join("\n");
}

function sendAlert(s: State, alert: Alert, text: string, send: SendMessage) {
  if (alert.threadId === statusThread || alert.ownerOnly === true) return send(text);

  const buttons: AlertButton[] = [];
  const action = alert.action.type;
  const recommendation = alert.recommendation;
  if (action === "merge" || action === "approve" ||
      (recommendation?.trim() && redactCode(recommendation, s) === recommendation)) {
    buttons.push({ text: "Approve", callback_data: "y" });
  }
  buttons.push({ text: "Decline", callback_data: "n" });
  Object.assign(alert, { telegramKeyboard: true, telegramClosureText: true });
  return send(text, { keyboard: [buttons] });
}

export async function clearAlertKeyboard(alert: Alert, remove: RemoveKeyboard): Promise<void> {
  if (alert.telegramMessageId === undefined || !("telegramKeyboard" in alert) || alert.telegramKeyboard !== true) return;
  try {
    await remove(alert.telegramMessageId);
  } catch {
    // The alert is already resolved. Telegram may have removed the message.
  }
}

type Notification = { out: object; decision?: AuditDecision; superseded?: Alert[] };

function alertResult(
  alertId: string, sent: boolean, deduped: boolean, held: boolean, decision?: AuditDecision,
): Notification {
  return { out: { alertId, sent, deduped, held }, decision };
}

function alertDecision(alert: Alert, did: string, rule: string): AuditDecision {
  return {
    threadId: alert.threadId, project: alert.project,
    saw: `Telegram alert #${alert.id} (${alert.kind})`, did, rule, outcome: "asked",
  };
}

function reminderDue(alert: Alert, now: Date, reminderHours: number): boolean {
  const available = alert.status === "open" ||
    (alert.status === "snoozed" && Date.parse(alert.snoozeUntil ?? "") <= now.getTime());
  return available && alert.ownerOnly !== true && !alert.remindedAt && alert.telegramMessageId !== undefined &&
    now.getTime() - Date.parse(alert.sentAt) >= reminderHours * 3_600_000;
}

async function remind(alert: Alert, now: Date, send: SendMessage): Promise<AuditDecision> {
  await send(`Reminder for #${alert.id}. Reply to the original alert above.`, {
    replyTo: alert.telegramMessageId,
  });
  alert.status = "open";
  delete alert.snoozeUntil;
  alert.remindedAt = now.toISOString();
  return alertDecision(alert, "Sent the unanswered-alert reminder", "telegram.reminder");
}

async function flush(s: State, policy: Policy, now: Date, send: SendMessage): Promise<Notification> {
  if (inQuietHours(policy, now)) return { out: { sent: false, count: 0 } };
  const held = [...new Set(s.heldAlerts)].map((id) => s.alerts[id]).filter((a) => a?.status === "open");
  s.heldAlerts = held.map((a) => a.id);
  if (held.length === 0) {
    // The sweep skips unchanged threads and still calls --flush.
    const due = Object.values(s.alerts).find((alert) => reminderDue(alert, now, policy.reminder_hours));
    if (!due) return { out: { sent: false, count: 0 } };
    const decision = await remind(due, now, send);
    return { out: { sent: true, count: 1, reminded: due.id }, decision };
  }

  // The batch parser uses blank lines as boundaries. Send multiline
  // recommendations individually and keep owner-only notices out of reply batches.
  const standalone = (alert: Alert) => alert.ownerOnly === true || /[\r\n]/.test(alert.recommendation ?? "");
  const batch = held.length > 1 && !standalone(held[0]);
  let message = batch ? batchHeading : "";
  const delivered: Alert[] = [];
  for (const alert of held) {
    if (delivered.length > 0 && (!batch || standalone(alert))) break;
    // The initial code was discarded when this alert was held. Only its
    // replacement hash is persisted once Telegram accepts the outgoing batch.
    const code = randomBytes(16).toString("hex");
    const block = alertText(alert, code, batch);
    const candidate = message ? message + "\n\n" + block : block;
    if (candidate.length > TELEGRAM_TEXT_LIMIT) break;
    message = candidate;
    alert.codeHash = createHash("sha256").update(code).digest("hex");
    delivered.push(alert);
  }

  const { messageId } = await (batch ? send(message) : sendAlert(s, delivered[0], message, send));
  for (const alert of delivered) {
    alert.telegramMessageId = messageId;
    alert.sentAt = now.toISOString();
  }
  s.heldAlerts = s.heldAlerts.slice(delivered.length);
  return {
    out: { sent: true, count: delivered.length, messageId },
    decision: {
      saw: "Quiet hours ended", did: `Sent ${delivered.length} held Telegram alerts`,
      rule: "telegram.quiet_hours", outcome: "asked",
    },
  };
}

async function notifyAlert(
  s: State, args: Fields, action: AlertAction, quiet: boolean, now: Date,
  reminderHours: number, send: SendMessage,
): Promise<Notification> {
  const active = Object.values(s.alerts).filter((a) => a.threadId === args.thread && a.status !== "resolved");
  const ownerOnly = args["owner-only"] === true;
  const existing = active.find((a) => (a.ownerOnly === true) === ownerOnly && (
    a.fingerprint === args.fingerprint ||
    (action.type === "answer" && a.action.type === "answer" && a.action.requestId === action.requestId)
  ));
  if (existing) {
    const held = s.heldAlerts.includes(existing.id);
    if (held) return alertResult(existing.id, false, true, true);
    if (!quiet && reminderDue(existing, now, reminderHours)) {
      const decision = await remind(existing, now, send);
      return alertResult(existing.id, true, true, false, decision);
    }
    return alertResult(existing.id, false, true, false);
  }

  const { alert, code } = createAlert(s, {
    threadId: args.thread, project: args.project, kind: args.kind, action, fingerprint: args.fingerprint,
  });
  alert.title = args.title;
  alert.ask = args.ask;
  if (ownerOnly) alert.ownerOnly = true;
  if (args.recommend !== undefined) alert.recommendation = args.recommend;
  for (const superseded of active) superseded.status = "resolved";
  const supersededIds = new Set(active.map((a) => a.id));
  s.heldAlerts = s.heldAlerts.filter((id) => !supersededIds.has(id));
  alert.sentAt = now.toISOString();
  if (quiet) {
    s.heldAlerts.push(alert.id);
    return { ...alertResult(alert.id, false, false, true,
      alertDecision(alert, "Held Telegram alert", "telegram.quiet_hours")), superseded: active };
  }
  const { messageId } = await sendAlert(s, alert, alertText(alert, code), send);
  alert.telegramMessageId = messageId;
  return { ...alertResult(alert.id, true, false, false,
    alertDecision(alert, "Sent Telegram alert", args.urgent ? "telegram.urgent" : "telegram.alert")), superseded: active };
}

async function commitNotification(fn: (state: State) => Promise<Notification>, remove: RemoveKeyboard): Promise<CommandResult> {
  const { out, decision, superseded = [] } = await withState(fn);
  await Promise.all(superseded.map((alert) => clearAlertKeyboard(alert, remove)));
  // Preserve Telegram delivery state even if writing the audit log subsequently fails.
  if (decision) await audit(decision);
  return { exit: 0, out };
}

async function notifyUrgentText(text: string, send: SendMessage, now?: Date): Promise<CommandResult> {
  const hash = createHash("sha256").update(text).digest("hex");
  const deliver = async (message: string): Promise<CommandResult> => ({ exit: 0, out: await send(message) });
  let delivery: Promise<CommandResult> | undefined;
  try {
    return await withState(async (s): Promise<CommandResult> => {
      const recent = s.recentUrgentTexts ?? [];
      const prior = recent.find((entry) => entry.hash === hash);
      if (prior) {
        const elapsed = (now ?? new Date()).getTime() - Date.parse(prior.sentAt);
        if (elapsed >= 0 && elapsed < 3_600_000) {
          prior.suppressed++;
          return { exit: 0, out: { sent: false, suppressed: true, repeats: prior.suppressed } };
        }
      }
      const suffix = prior?.suppressed
        ? ` (repeated ${prior.suppressed} ${prior.suppressed === 1 ? "time" : "times"} since ${prior.sentAt.slice(11, 16)} UTC)`
        : "";
      const message = text.length + suffix.length <= TELEGRAM_TEXT_LIMIT ? text + suffix : text;
      delivery = deliver(message);
      const result = await delivery;
      s.recentUrgentTexts = [
        ...recent.filter((entry) => entry.hash !== hash),
        { hash, sentAt: (now ?? new Date()).toISOString(), suppressed: 0 },
      ].slice(-20);
      return result;
    });
  } catch {
    // Fail open on state errors, but don't retry a Telegram attempt.
    return delivery ?? deliver(text);
  }
}

export async function run(
  args: string[],
  deps: { policy?: Policy; now?: Date; send?: SendMessage; removeKeyboard?: RemoveKeyboard } = {},
): Promise<CommandResult> {
  const send = deps.send ?? sendMessage;
  const remove = deps.removeKeyboard ?? removeKeyboard;
  if (args[0] === "--text" && args.length === 2) {
    const text = args[1];
    return text.startsWith("Urgent:") ? notifyUrgentText(text, send, deps.now) : { exit: 0, out: await send(text) };
  }

  const isFlush = args.length === 1 && args[0] === "--flush";
  const policy = deps.policy ?? loadPolicy();
  if (isFlush) return commitNotification((s) => {
    const now = deps.now ?? new Date();
    return flush(s, policy, now, send);
  }, remove);

  let values: unknown;
  try {
    const parsed = parseArgs({
      args, tokens: true,
      options: {
        thread: { type: "string" }, project: { type: "string" }, title: { type: "string" },
        kind: { type: "string" }, ask: { type: "string" }, recommend: { type: "string" },
        fingerprint: { type: "string" }, action: { type: "string" }, pr: { type: "string" },
        head: { type: "string" }, request: { type: "string" }, urgent: { type: "boolean" }, "owner-only": { type: "boolean" },
      },
    });
    const names = parsed.tokens.map((token) => token.kind === "option" && token.name);
    if (new Set(names).size !== names.length) throw new Error();
    values = parsed.values;
  } catch {
    throw new Error("Invalid or duplicate notify options");
  }
  const parsed = fields.safeParse(values);
  if (!parsed.success) throw new Error(`Missing or invalid --${String(parsed.error.issues[0].path[0])}`);
  const input = parsed.data;
  const action = actionFrom(input);
  if (input["owner-only"] && action.type !== "none") throw new Error("--owner-only requires --action none");
  const question = input.kind === "question" || action.type === "answer";
  if (question && (input.recommend?.length ?? 0) > MAX_QUESTION_RECOMMENDATION) {
    return { exit: 2, out: {
      code: "recommendation_too_long",
      reason: `Question recommendation exceeds ${MAX_QUESTION_RECOMMENDATION} characters`,
    } };
  }
  if (input.recommend !== undefined && !input.recommend.trim()) throw new Error("Missing or invalid --recommend");
  if (!question) {
    if (input.recommend !== undefined) input.recommend = singleLine(input.recommend, 240);
    else if (!input["owner-only"]) throw new Error("Missing or invalid --recommend");
  }
  return commitNotification((s) => {
    const now = deps.now ?? new Date();
    return notifyAlert(s, input, action, !input.urgent && inQuietHours(policy, now), now, policy.reminder_hours, send);
  }, remove);
}

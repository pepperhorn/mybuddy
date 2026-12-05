import { readFile } from "node:fs/promises";
import { z } from "zod";
import { clearAlertKeyboard, run as notify } from "./notify";
import { verifyAlertCode } from "../core/alerts";
import { auditInbound } from "../core/audit";
import { humanSpoke } from "../core/counter";
import { isDryRun, loadPolicy } from "../core/policy";
import { readState, withState } from "../core/state";
import type { Alert, Policy, State } from "../core/types";
import { parseFlags, required } from "../gate/args";
import { applyGate, type InboundGateDeps } from "../inbound/gated";
import { answerCallback, readTelegramConfig, removeKeyboard, sendMessage, type AnswerCallback, type RemoveKeyboard, type SendMessage } from "../telegram/client";
import { NotFromOwner, parseCallback, parseUpdate, readCallback, redactCode, statusThread, type CallbackUpdate } from "../telegram/parse";
import { ownerOnlyNotice, singleLine } from "../telegram/text";

type Marked = { threadId: string; marker: string };
type Next = { type: "none" | "status" } |
  (Marked & { text: string } & ({ type: "go_ahead" | "deny" | "relay" | "note" } | { type: "answer"; requestId: string }));
type Result = { exit: 0 | 1 | 2; out: { reply: string; next: Next; urgentAlert?: "sent" | "unconfirmed"; callbackAnswer?: "failed"; receipt?: "failed" } };
type GateDecision = { alert: Alert; code: string; approvalText?: string };
type Decision = ((Result & { resolvedAlert?: Alert }) | { notice: string } | GateDecision) &
  { callbackText?: string; needsWordsFor?: string };
type Deps = InboundGateDeps & { send?: SendMessage; now?: Date; answerCallback?: AnswerCallback; removeKeyboard?: RemoveKeyboard };

const statusConfirmation = "Reply to my status message with /resume (or /dryrun off) to confirm.";
const replyToAlert = "Reply to the original alert message to approve it.";
const noOpenAlerts = "No open alerts.";
const ownerOnlyCallback = "Owner-only alert";

function alertReference(alert: Alert, state: State, code?: string): string {
  const title = typeof alert.title === "string" ? singleLine(redactCode(alert.title, state, code), 160) : "";
  return `(alert #${alert.id}, ${JSON.stringify(title || alert.kind)})`;
}

function result(reply: string, next: Next = { type: "none" }, exit: Result["exit"] = 0): Result {
  return { exit, out: { reply, next } };
}

function overview(state: State, policy: Policy): string {
  return `Mybuddy: ${state.paused ? "paused" : "active"}. Dry run: ${isDryRun(policy, state) ? "on" : "off"}.`;
}

function alertList(state: State): string {
  const active = Object.values(state.alerts).filter((alert) => alert.status !== "resolved");
  const lines = active.slice(0, 16).map((alert) => {
    const { title } = alert;
    const label = typeof title === "string" ? title : alert.kind;
    return `#${alert.id} · ${singleLine(label, 120)}${alert.status === "snoozed" ? " (snoozed)" : ""}`;
  });
  if (active.length > lines.length) lines.push(`…and ${active.length - lines.length} more`);
  return lines.join("\n");
}

const receiptQuery = z.object({
  from: z.object({ id: z.int().positive() }),
  message: z.object({ message_id: z.int().positive(), chat: z.object({ id: z.int() }), text: z.unknown().optional() }),
});

function tapReceipt(callback: CallbackUpdate, s: State, decision: Decision) {
  if (decision.callbackText === ownerOnlyCallback) return;
  // Even a stale or inaccessible message can be acknowledged. This narrower
  // parse only controls the receipt and never supplies proof to a decision.
  const { data } = receiptQuery.safeParse(callback.query);
  if (!data) return;
  const { from, message } = data;
  try {
    const config = readTelegramConfig();
    if (from.id !== config.user_id || message.chat.id !== config.chat_id) return;
  } catch {
    return; // Can't identify the owner without valid configuration.
  }
  const replyTo = message.message_id;
  const acting = "alert" in decision ? decision.alert : "resolvedAlert" in decision ? decision.resolvedAlert : undefined;
  if (acting) return { replyTo, text: `👍 Got it. Working on #${acting.id}…` };
  if (decision.needsWordsFor) return { replyTo, text: `👍 Got it. #${decision.needsWordsFor} needs your answer in words.` };
  const matches = Object.values(s.alerts).filter((alert) => alert.telegramMessageId === replyTo);
  const alert = matches.length === 1 ? matches[0] : undefined;
  const label = alert ? `#${alert.id}` : "This alert";
  // Use the stored message binding, never the existence of the quoted alert ID.
  const header = typeof message.text === "string" ? /^#a[0-9a-z]{3}(?=\s|$)/.exec(message.text)?.[0] : undefined;
  if (alert?.status === "open" && alert.threadId !== statusThread && !s.heldAlerts.includes(alert.id) &&
      (decision.callbackText === "Ignored" || (header && header !== label))) {
    return { replyTo, text: `👍 Got it, but this button is no longer valid for ${label}. Reply to the alert message with y or n.` };
  }
  return { replyTo, text: `👍 Got it. ${label} was already handled.` };
}

async function decide(input: unknown, policy: Policy, now: Date, callback?: CallbackUpdate) {
  async function decisionFor(s: State): Promise<Decision> {
    const tapped = callback === undefined ? undefined : parseCallback(callback, s);
    if (typeof tapped === "string") {
      await auditInbound({ saw: "Telegram callback", did: "ignored callback", rule: "inbound.callback", outcome: "refused" });
      return { ...result(""), callbackText: tapped };
    }
    let parsed;
    try {
      parsed = tapped ?? parseUpdate(input, s);
    } catch (error) {
      if (!(error instanceof NotFromOwner)) throw error;
      await auditInbound({ saw: "Telegram update", did: "rejected non-owner or invalid update", rule: "inbound.owner", outcome: "refused" });
      return result("", { type: "none" }, 2);
    }
    const { verb, alertId, code } = parsed;
    const alert = alertId ? s.alerts[alertId] : undefined;
    const proven = alert !== undefined && code !== undefined && verifyAlertCode(s, alert.id, code);
    const record = (did: string, outcome: "done" | "refused" = "done", rule = `inbound.${verb}`, action?: "relay" | "deny", text?: string) =>
      auditInbound({ threadId: alert?.threadId, project: alert?.project,
        saw: alert ? `Telegram ${verb} for #${alert.id}` : `Telegram ${verb}`, did, rule, outcome,
        ...(text === undefined ? {} : { alertId, decision: text, ownerProven: proven }) }, action);

    switch (verb) {
      case "pause":
      case "dryrun_on":
        await record(verb === "pause" ? "paused supervisor" : "enabled dry run");
        if (verb === "pause") s.paused = true;
        else s.dryRunOverride = true;
        return result(overview(s, policy));
      case "resume":
      case "dryrun_off":
        if (!proven || alert.status !== "open") {
          await record("confirmation required", "refused");
          return { notice: overview(s, policy) };
        }
        await record(verb === "resume" ? "resumed supervisor" : "disabled dry run");
        if (verb === "resume") s.paused = false;
        else s.dryRunOverride = false;
        if (alert.threadId === statusThread) alert.status = "resolved";
        return result(overview(s, policy));
      case "status":
        await record("requested status");
        return result(redactCode(`${overview(s, policy)}\n${alertList(s) || noOpenAlerts}`, s, code), { type: "status" });
      case "unknown": {
        await record("asked which alert", "refused");
        const list = alertList(s);
        if (!list) return result(noOpenAlerts);
        return result(redactCode(`Reply to the alert message itself. Swipe or long-press the alert, then choose Reply and send y, n, or text.\n${list}`, s));
      }
    }

    if (!alert) throw new Error("Missing alert for Telegram decision");
    const { id, threadId, action } = alert;
    if (alert.ownerOnly === true) {
      await record("owner-only alert", "refused", "inbound.owner_only");
      return { ...result(ownerOnlyNotice, { type: "none" }, 2), callbackText: ownerOnlyCallback };
    }
    const threadAlert = threadId !== statusThread;
    const reference = () => alertReference(alert, s, code);
    switch (verb) {
      case "yes":
        if (action.type === "answer" && (typeof alert.recommendation !== "string" ||
            !alert.recommendation.trim() || redactCode(alert.recommendation, s, code) !== alert.recommendation)) {
          await record("requested answer in words", "refused");
          return { ...result("Please reply with the answer in words. I will relay it to the thread."), needsWordsFor: id };
        }
        if ((action.type !== "none" || threadAlert) && !proven) {
          await record("original alert reply required", "refused");
          return result(replyToAlert, { type: "none" }, 2);
        }
        if (threadAlert && action.type === "none") {
          const recommendation = alert.recommendation;
          const text = typeof recommendation === "string" && recommendation.trim() && redactCode(recommendation, s, code) === recommendation
            ? `Shaun decided via Telegram ${reference()}: ${recommendation}` : undefined;
          const entry = text === undefined
            ? await record("requested relay text", "refused")
            : await record("relay owner recommendation", "done", "inbound.relay", "relay", text);
          humanSpoke(s, threadId, now.toISOString());
          if (text === undefined) return { ...result("Please reply with the text you want to send to the thread."), needsWordsFor: id };

          alert.status = "resolved";
          return { ...result(`Sending the recommendation for #${id} to the thread.`,
            { type: "relay", threadId, marker: `[mybuddy #${entry.id}]`, text }), resolvedAlert: alert };
        }
        // Approve and answer already reset the cap under the gate's own proof check.
        if (proven && threadAlert && action.type === "merge") {
          humanSpoke(s, threadId, now.toISOString());
        }
        if (action.type === "approve" && code !== undefined) {
          const ask = typeof alert.ask === "string" ? singleLine(redactCode(alert.ask, s, code), 850) : "";
          const recommendation = typeof alert.recommendation === "string" ? singleLine(redactCode(alert.recommendation, s, code), 1500) : "";
          const details = [ask, recommendation].filter(Boolean).join(" → ");
          return { alert, code, approvalText: `Shaun approved via Telegram ${reference()}${details ? `: ${details}` : "."}` };
        }
        if (action.type !== "none" && code !== undefined) return { alert, code };
        await record("no proposed action");
        return result(`Alert #${id} has no action to approve.`);
      case "snooze":
        await record("snoozed alert");
        alert.status = "snoozed";
        alert.snoozeUntil = new Date(now.getTime() + parsed.snoozeMinutes! * 60_000).toISOString();
        return result(`Snoozed #${id} until ${alert.snoozeUntil}.`);
      case "no":
      case "relay": {
        const deny = verb === "no";
        if (deny && threadAlert && action.type === "none") {
          await record("dismissed alert");
          alert.status = "resolved";
          if (proven) humanSpoke(s, threadId, now.toISOString());
          return { ...result(`Dismissed #${id}.`), resolvedAlert: alert };
        }
        if (!threadAlert) {
          await record("handled status notice", "done", "inbound.status_notice");
          if (deny) alert.status = "resolved";
          return result(overview(s, policy));
        }
        const text = deny ? `Shaun declined via Telegram ${reference()}.` :
          `Shaun replied via Telegram ${reference()}: ${redactCode(parsed.text, s, code)}`;
        const entry = await record(
          deny ? "relay denial" : "relay owner message", "done", "inbound.relay", deny ? "deny" : "relay", text,
        );
        if (deny) alert.status = "resolved";
        if (proven) humanSpoke(s, threadId, now.toISOString());
        const marked = { threadId, marker: `[mybuddy #${entry.id}]`, text };
        return deny
          ? { ...result(`Denied #${id}.`, { type: "deny", ...marked }), resolvedAlert: alert }
          : result(`Relaying your reply to #${id}.`, { type: "relay", ...marked });
      }
    }
  }
  return withState(async (s) => {
    const decision = await decisionFor(s);
    return { decision, receipt: callback && tapReceipt(callback, s, decision) };
  });
}

async function gatedDecision({ alert, code, approvalText }: GateDecision, deps: Deps): Promise<Result> {
  let gate;
  try {
    gate = await applyGate(alert, code, deps, approvalText);
  } catch {
    await auditInbound({ threadId: alert.threadId, project: alert.project, saw: `Telegram yes for #${alert.id}`,
      did: "inbound gate failed", rule: "inbound.gate", outcome: "error" });
    return result("The approval gate failed. Check the audit log before retrying.", { type: "none" }, 1);
  }
  const out = gate.out as Record<string, unknown>;
  // Gate diagnostics may include GitHub-supplied details. Keep proof private.
  const safe = (text: string) => singleLine(text.replaceAll(code, "[redacted]"), 650);
  const marker = typeof out.marker === "string" && /^\[mybuddy #[a-z0-9-]+\]$/.test(out.marker) &&
    !out.marker.includes(code) ? out.marker : undefined;
  if (alert.action.type === "merge") {
    if (typeof out.alarm === "string") {
      const reply = `Merge requires urgent review: ${safe(out.alarm)}. Check GitHub before retrying.`;
      let urgentAlert: "sent" | "unconfirmed" = "sent";
      try {
        await (deps.send ?? sendMessage)(`Urgent: ${reply}`);
      } catch {
        urgentAlert = "unconfirmed";
      }
      return { exit: 1, out: { reply, next: { type: "none" }, urgentAlert } };
    }
    if (gate.stale || out.mode === "auto") {
      return result("The approval alert is no longer open. Wait for a current alert.", { type: "none" }, 2);
    }
    const text = typeof out.text === "string" && !out.text.includes(code) ? out.text : undefined;
    if (gate.exit === 0 && out.phOrch === true && out.mode === "human" && out.allowed === true && out.merged === false) {
      if (!marker || !text) return result("The gate did not mark the merge approval for relay.", { type: "none" }, 1);
      return result("Merge approval passed to the lead.", { type: "note", threadId: alert.threadId, marker, text });
    }
    if (gate.exit === 0 && out.merged === true) {
      if (!marker || !text) return result("The pull request merged, but the gate did not mark the thread note.", { type: "none" }, 1);
      return result("Pull request merged.", { type: "note", threadId: alert.threadId, marker, text });
    }
    if (out.dryRun === true) return result("The pull request did not merge because dry run is on.");
    const reasons = Array.isArray(out.reasons) ? out.reasons.filter((r): r is string => typeof r === "string") : [];
    if (out.phOrch === true) {
      return result(reasons.length
        ? `Merge approval was not passed to the lead — ${safe(reasons.join(", "))}.`
        : "Merge approval was not passed to the lead. Check the audit log.", { type: "none" }, gate.exit);
    }
    return result(reasons.length ? `Merge did not complete: ${safe(reasons.join(", "))}.` :
      "The pull request did not merge. Check the audit log.", { type: "none" }, gate.exit);
  }

  if (gate.exit === 0 && out.allowed === true && marker) {
    const marked = { threadId: alert.threadId, marker };
    if (approvalText !== undefined) return result("Approval accepted.", { type: "go_ahead", ...marked, text: approvalText });
    if (typeof out.requestId === "string" && out.requestId.length > 0 && !out.requestId.includes(code) && alert.recommendation) {
      return result("Answer accepted.", { type: "answer", ...marked, requestId: out.requestId, text: alert.recommendation });
    }
    return result("The gate did not identify the pending question.", { type: "none" }, 1);
  }
  const reason = typeof out.reason === "string" ? ` ${safe(out.reason)}.` : "";
  return result(`The approval did not go through.${reason}`, { type: "none" }, gate.exit || 1);
}

async function acknowledgeCallback(id: string | undefined, text: string, answer: AnswerCallback): Promise<boolean> {
  if (id === undefined) return true;
  try {
    await answer(id, text);
    return true;
  } catch {
    return false;
  }
}

async function performDecision(decision: Decision, policy: Policy, now: Date, deps: Deps): Promise<Result> {
  const remove = deps.removeKeyboard ?? removeKeyboard;
  if ("notice" in decision) {
    await notify(["--thread", statusThread, "--project", "mybuddy", "--kind", "attention", "--title", "Supervisor status",
      "--ask", decision.notice, "--recommend", statusConfirmation,
      "--fingerprint", decision.notice, "--urgent"], { policy, now, send: deps.send });
    return result(statusConfirmation);
  }
  if ("alert" in decision) {
    const gated = await gatedDecision(decision, deps);
    if ("telegramKeyboard" in decision.alert && decision.alert.telegramKeyboard === true) {
      const saved = (await readState().catch(() => undefined))?.alerts[decision.alert.id];
      if (saved?.status === "resolved") await clearAlertKeyboard(saved, remove);
    }
    return gated;
  }
  if (decision.resolvedAlert) await clearAlertKeyboard(decision.resolvedAlert, remove);
  return { exit: decision.exit, out: decision.out };
}

export async function run(args: string[], deps: Deps = {}): Promise<Result> {
  const flags = parseFlags(args, { "update-file": "string" });
  required(flags, ["update-file"], "inbound --update-file <path>");
  let update: unknown;
  try {
    update = JSON.parse(await readFile(flags["update-file"]!, "utf8"));
  } catch {
    throw new Error("Could not read a JSON Telegram update");
  }
  const now = deps.now ?? new Date();
  const callback = readCallback(update);
  const answer = deps.answerCallback ?? answerCallback;
  let policy: Policy;
  let decision: Decision;
  let receipt: ReturnType<typeof tapReceipt>;
  try {
    policy = loadPolicy(deps.policyPath);
    ({ decision, receipt } = await decide(update, policy, now, callback));
  } catch (error) {
    await acknowledgeCallback(callback?.id, "Could not handle", answer);
    throw error;
  }
  const acknowledged = await acknowledgeCallback(callback?.id, decision.callbackText ?? "Received", answer);
  let receiptFailed = false;
  if (receipt) {
    try {
      await (deps.send ?? sendMessage)(receipt.text, { replyTo: receipt.replyTo });
    } catch {
      receiptFailed = true;
    }
  }
  const outcome = await performDecision(decision, policy, now, deps);
  if (!acknowledged) outcome.out.callbackAnswer = "failed";
  if (receiptFailed) outcome.out.receipt = "failed";
  return outcome;
}

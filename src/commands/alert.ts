import { z } from "zod";
import type { CommandResult } from "../cli";
import { audit } from "../core/audit";
import { loadPolicy } from "../core/policy";
import { readState, withState } from "../core/state";
import { alertCloseReasons, type Alert, type AlertCloseReason, type Policy } from "../core/types";
import { parseFlags } from "../gate/args";
import { defaultGh, parsePrUrl, samePr, type GhRunner } from "../github/pr";
import { appendAlertFooter, removeKeyboard, type AppendAlertFooter, type RemoveKeyboard } from "../telegram/client";
import { statusThread } from "../telegram/parse";

const usage = "Usage: alert close --thread <id> [--alert <id>] --reason handled|merged|closed|superseded|answered";
const labels: Record<AlertCloseReason, string> = {
  handled: "Handled in T3",
  merged: "Merged",
  closed: "Closed",
  superseded: "Replaced by a newer alert",
  answered: "Answered in T3",
};
const sha = z.string().regex(/^[0-9a-f]{40}$/i);
const prSchema = z.object({
  html_url: z.string(),
  number: z.int().positive(),
  state: z.enum(["open", "closed"]),
  merged: z.boolean(),
  head: z.object({ sha }),
});

async function readPr(url: string, gh: GhRunner) {
  try {
    const wanted = parsePrUrl(url);
    // Closure needs state and head, not the checks, diff or reviews used to authorize merges.
    const result = await gh(["api", "--hostname", "github.com", "--method", "GET",
      `repos/${wanted.repo}/pulls/${wanted.number}`]);
    if (result.code !== 0) return;
    const pr = prSchema.parse(JSON.parse(result.stdout));
    if (!samePr(wanted, parsePrUrl(pr.html_url)) || pr.number !== wanted.number ||
        (pr.merged && pr.state !== "closed")) return;
    return pr;
  } catch {
    return; // A failed or untrusted read cannot close the alert.
  }
}

type Refusal = { reason: string; currentReason?: "merged" | "closed" | "superseded" };

async function checkReason(
  alert: Alert, reason: AlertCloseReason,
  getPr: (url: string) => ReturnType<typeof readPr>,
): Promise<Refusal | undefined> {
  if (reason === "handled") return;
  if (reason === "answered") {
    return alert.action.type === "answer" ? undefined : { reason: "Alert has no pending request" };
  }
  if (alert.action.type !== "merge") return { reason: "Alert has no pull request action" };
  const pr = await getPr(alert.action.prUrl);
  if (!pr) return { reason: "Could not verify pull request with GitHub" };

  const moved = sha.safeParse(alert.action.headSha).success &&
    pr.head.sha.toLowerCase() !== alert.action.headSha.toLowerCase();
  const terminal = pr.state === "closed" ? (pr.merged ? "merged" : "closed") : undefined;
  if (reason === terminal || (reason === "superseded" && moved)) return;
  return {
    reason: "GitHub did not confirm the requested closure reason",
    currentReason: terminal ?? (moved ? "superseded" : undefined),
  };
}

type Deps = {
  gh?: GhRunner;
  policy?: Policy;
  now?: Date;
  appendAlertFooter?: AppendAlertFooter;
  removeKeyboard?: RemoveKeyboard;
};

const paused: CommandResult = { exit: 2, out: { paused: true, reason: "Supervisor is paused" } };

export async function run([command, ...args]: string[], deps: Deps = {}): Promise<CommandResult> {
  const { thread, alert: id, reason } = (() => {
    try {
      if (command !== "close") throw new Error();
      return parseFlags(args, { thread: "string", alert: "string", reason: "string" });
    } catch {
      throw new Error(usage);
    }
  })();
  const parsed = z.enum(alertCloseReasons).safeParse(reason);
  if (!thread?.trim() || !parsed.success || (id !== undefined && !/^a[0-9a-z]{3}$/.test(id))) {
    throw new Error(usage);
  }
  if (thread === statusThread) return { exit: 2, out: { reason: "Not a T3 thread alert" } };
  const closeReason = parsed.data;
  const snapshot = await readState();
  if (snapshot.paused) return paused;
  const candidates = Object.values(snapshot.alerts)
    .filter((a) => a.status === "open" && a.threadId === thread && (id === undefined || a.id === id));
  if (!candidates.length) return { exit: 0, out: { closed: [], refused: [] } };

  const policy = deps.policy ?? loadPolicy();
  const clock = new Intl.DateTimeFormat("en-GB", {
    timeZone: policy.quiet_hours?.tz, hourCycle: "h23",
    year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", timeZoneName: "short",
  });
  const prs = new Map<string, ReturnType<typeof readPr>>();
  const getPr = (url: string) => {
    const lookup = prs.get(url) ?? readPr(url, deps.gh ?? defaultGh);
    prs.set(url, lookup);
    return lookup;
  };
  // Read GitHub without holding the state lock. Alert action identity is fixed at creation.
  const checks = await Promise.all(candidates.map(async (a) => [a.id, await checkReason(a, closeReason, getPr)] as const));
  const result = await withState((state) => {
    if (state.paused) return;
    const closed: { alert: Alert; singleMessageId?: number }[] = [];
    const refused: ({ id: string } & Refusal)[] = [];
    const now = deps.now ?? new Date();
    const footer = `✅ ${labels[closeReason]} · ${clock.format(now)}`;
    const messageCounts = new Map<number, number>();
    for (const { telegramMessageId: messageId } of Object.values(state.alerts)) {
      if (messageId !== undefined) messageCounts.set(messageId, (messageCounts.get(messageId) ?? 0) + 1);
    }
    for (const [alertId, refusal] of checks) {
      const alert = state.alerts[alertId];
      if (alert?.status !== "open" || alert.threadId !== thread) continue;
      if (refusal) {
        refused.push({ id: alertId, ...refusal });
        continue;
      }

      alert.status = "resolved";
      alert.resolvedAt = now.toISOString();
      alert.resolvedReason = closeReason;
      const messageId = alert.telegramMessageId;
      const hasKeyboard = "telegramKeyboard" in alert && alert.telegramKeyboard === true;
      closed.push({
        alert,
        singleMessageId: hasKeyboard && messageId !== undefined && messageCounts.get(messageId) === 1
          ? messageId : undefined,
      });
    }
    const closedIds = new Set(closed.map(({ alert }) => alert.id));
    state.heldAlerts = state.heldAlerts.filter((alertId) => !closedIds.has(alertId));
    return { closed, refused, footer };
  });
  if (!result) return paused;

  for (const { alert } of result.closed) {
    await audit({
      threadId: alert.threadId, project: alert.project, saw: `Telegram alert #${alert.id} (${alert.kind})`,
      did: `Resolved alert: ${closeReason}`, rule: "telegram.alert.close", outcome: "done",
    });
  }
  const closed = await Promise.all(result.closed.map(async ({ alert, singleMessageId }) => {
    const id = alert.id;
    if (singleMessageId === undefined) return { id, edited: false };
    try {
      if (alert.telegramClosureText) await (deps.appendAlertFooter ?? appendAlertFooter)(singleMessageId, result.footer);
      else await (deps.removeKeyboard ?? removeKeyboard)(singleMessageId);
      return { id, edited: true };
    } catch {
      return { id, edited: false };
    }
  }));
  return { exit: result.refused.length ? 2 : 0, out: { closed, refused: result.refused } };
}

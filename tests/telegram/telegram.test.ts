import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { run as alertCommand } from "../../src/commands/alert";
import { run as digest } from "../../src/commands/digest";
import { run as inbound } from "../../src/commands/inbound";
import { run as notify } from "../../src/commands/notify";
import { run as stateCommand } from "../../src/commands/state";
import { createAlert, verifyAlertCode } from "../../src/core/alerts";
import { audit, auditAlertClosure, auditGate, readAudit, type AuditDecision } from "../../src/core/audit";
import { loadPolicy } from "../../src/core/policy";
import { readState, withState } from "../../src/core/state";
import { alertCloseLabels, alertCloseReasons } from "../../src/core/types";
import type { GhRunner } from "../../src/github/pr";
import { createTelegramApi, createTelegramClient, TELEGRAM_TEXT_LIMIT, type SendMessage } from "../../src/telegram/client";
import { NotFromOwner, parseCallback, parseUpdate } from "../../src/telegram/parse";
import { batchHeading } from "../../src/telegram/text";
import { runStateDir, stateDir } from "../setup";

const token = "123:synthetic-token";
const config = { chat_id: 42, user_id: 42, chat_type: "private" };
const base = new Date("2026-11-22T00:00:00Z");
const policy = loadPolicy();
const quietPolicy = { ...policy, quiet_hours: { start: "22:00", end: "07:00", tz: "UTC" } };
let dir: string;
let messages: ({ text: string } & Parameters<SendMessage>[1])[];

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "mybuddy-telegram-"));
  process.env.MYBUDDY_STATE_DIR = dir;
  await writeFile(join(dir, "telegram.json"), JSON.stringify(config));
  messages = [];
});

afterEach(async () => {
  process.env.MYBUDDY_STATE_DIR = runStateDir;
  await rm(dir, { recursive: true, force: true });
});

const send: SendMessage = async (text, opts) => {
  messages.push({ text, ...opts });
  return { messageId: messages.length };
};

const options = (now = base, policyOverride = policy) => ({
  now, policy: policyOverride, send, removeKeyboard: async () => {},
});
const alertArgs = (thread = "thread-a", fingerprint = "head-a") => [
  "--thread", thread, "--project", "studio", "--title", "Add export flow",
  "--kind", "merge", "--ask", "Wants to merge PR #12.", "--recommend", "merge.",
  "--fingerprint", fingerprint, "--action", "merge", "--pr",
  "https://github.com/acme/studio/pull/12", "--head", "head-sha",
];
const update = (text: string, original?: string, messageId?: number) => ({
  message: { chat: { id: 42 }, from: { id: 42 }, text, ...(original === undefined ? {} : {
    reply_to_message: { from: { id: 99, is_bot: true }, text: original, message_id: messageId },
  }) },
});
const codeFrom = (text: string) => text.match(/\nref: (\w+)$/)![1];

const closing = ["close", "--thread", "thread-a", "--reason"];
const closedAt = new Date("2026-11-22T12:34:00Z");
const oldHead = "a".repeat(40);
const newHead = "b".repeat(40);
const prUrl = "https://github.com/acme/studio/pull/12";
const github = (state = "open", merged = false, sha = oldHead, url = prUrl): GhRunner => async (args) => {
  expect(args).toEqual(["api", "--hostname", "github.com", "--method", "GET", "repos/acme/studio/pulls/12"]);
  return { code: 0, stderr: "", stdout: JSON.stringify({ state, merged, number: 12, head: { sha }, html_url: url }) };
};

test("close edits a new single alert with the exact original text and removes its keyboard", async () => {
  const dir = stateDir();
  await notify(alertArgs(), options());
  const original = messages[0].text;
  const code = codeFrom(original);
  const [id] = Object.keys((await readState()).alerts);
  await withState((s) => {
    s.dryRunOverride = true;
    s.threads["thread-a"] = { autoCount: 3, lastHumanAt: base.toISOString(), lastPosition: 4 };
  });
  const methods: string[] = [];
  const api = createTelegramApi(async (url, request) => {
    const method = url.split("/").at(-1)!;
    methods.push(method);
    expect(request.method).toBe("POST");
    const payload = JSON.parse(String(request.body));
    const target = { chat_id: 42, message_id: 1, reply_markup: { inline_keyboard: [] } };
    if (method === "editMessageReplyMarkup") {
      expect(payload).toEqual(target);
      return Response.json({ ok: true, result: { message_id: 1, text: original } });
    }
    expect(method).toBe("editMessageText");
    expect(payload).toEqual({ ...target, text: original + "\n✅ Handled in T3 · 22 Nov 2026, 07:34 GMT-5" });
    return Response.json({ ok: true, result: { message_id: 1, text: payload.text } });
  }, () => token);
  const deps = {
    appendAlertFooter: api.appendAlertFooter, now: closedAt,
    policy: { ...quietPolicy, quiet_hours: { ...quietPolicy.quiet_hours, tz: "America/New_York" } },
  };
  const before = await readState();
  const visible = (await stateCommand(["status"])).out;
  expect(visible).toMatchObject({ openAlerts: [{ id, threadId: "thread-a", kind: "merge",
    action: "merge", prUrl, headSha: "head-sha", sentAt: base.toISOString() }] });
  expect(JSON.stringify(visible)).not.toContain(before.alerts[id].codeHash);
  const result = await alertCommand([...closing, "handled", "--alert", id], deps);
  expect(result).toEqual({ exit: 0, out: { closed: [{ id, edited: true }], refused: [] } });
  expect(methods).toEqual(["editMessageReplyMarkup", "editMessageText"]);
  const state = await readState();
  expect(state.alerts[id]).toMatchObject({ status: "resolved", resolvedReason: "handled", resolvedAt: closedAt.toISOString() });
  expect(state.alerts[id].codeHash).toBe(before.alerts[id].codeHash);
  expect(state.threads).toEqual(before.threads);
  expect(state.dryRunOverride).toBe(true);
  expect(state.paused).toBe(false);
  expect((await stateCommand(["status"])).out).toMatchObject({ openAlerts: [] });
  expect(parseUpdate(update("y", original, 1), state).verb).toBe("unknown");
  expect(parseCallback({ id: "tap", query: {
    from: { id: 42 }, data: "y", message: { ...update("y", original, 1).message.reply_to_message, chat: { id: 42 } },
  } }, state)).toBe("Already handled");
  await notify(["--flush"], options(closedAt));
  expect(messages).toHaveLength(1);
  expect((await alertCommand([...closing, "handled", "--alert", id], deps)).out).toEqual({ closed: [], refused: [] });
  expect(methods).toHaveLength(2);
  const entries = (await readAudit()).filter((entry) => entry.rule === "telegram.alert.close");
  expect(entries).toHaveLength(1);
  expect(entries[0]).toMatchObject({ did: "Resolved alert: handled", origin: "agent", outcome: "done" });
  expect(entries[0].action).toBeUndefined();
  for (const name of ["state.json", "audit.jsonl"]) {
    expect(await readFile(join(dir, name), "utf8")).not.toContain(code);
  }
  expect(JSON.stringify(result)).not.toContain(code);
  const statusFile = join(dir, "status-update.json");
  await writeFile(statusFile, JSON.stringify(update("/status")));
  expect((await inbound(["--update-file", statusFile], { send })).out.reply).toContain("No open alerts.");
  expect(await digest([], send)).toEqual({ exit: 0, out: { sent: true, count: 1, messageId: 2 } });
  expect(messages[1].text).toContain(`#${id} · studio · "Add export flow" · Handled in T3 · Telegram edited`);
  expect(messages[1].text).not.toContain(code);
  expect(messages[1].text).not.toContain(before.alerts[id].codeHash);
  expect(await digest([], send)).toEqual({ exit: 0, out: { sent: false, count: 0 } });
});

test.each([
  ["merged", "closed", true, oldHead, "Merged"],
  ["closed", "closed", false, oldHead, "Closed"],
  ["superseded", "open", false, newHead, "Replaced by a newer alert"],
] as const)("close accepts %s only after checking GitHub", async (reason, state, merged, head, label) => {
  await notify([...alertArgs().slice(0, -1), oldHead], options());
  const [id] = Object.keys((await readState()).alerts);
  let footer: string | undefined;
  const fallback = reason === "superseded" ? [] : ["--alert", id, "--missing-thread"];
  const result = await alertCommand([...closing, reason, ...fallback], {
    gh: github(state, merged, head), now: closedAt,
    appendAlertFooter: async (mid, text) => { expect(mid).toBe(1); footer = text; },
  });
  expect(result).toEqual({ exit: 0, out: { closed: [{ id, edited: true }], refused: [] } });
  expect(footer).toStartWith(`✅ ${label} · `);
  expect((await readState()).alerts[id].resolvedReason).toBe(reason);
});

test("missing-thread closure leaves open PRs and excluded projects alone", async () => {
  await notify([...alertArgs().slice(0, -1), oldHead], options());
  const before = await readState();
  const [id] = Object.keys(before.alerts);
  const args = [...closing, "merged", "--alert", id, "--missing-thread"];
  const edits: number[] = [];
  const appendAlertFooter = async (mid: number) => { edits.push(mid); };
  expect((await alertCommand(args, { gh: github("open", false, newHead), appendAlertFooter })).exit).toBe(2);
  let reads = 0;
  const gh: GhRunner = async (args) => { reads++; return github("closed", true)(args); };
  expect((await alertCommand(args, { gh, appendAlertFooter, policy: { ...policy, ignore_projects: ["studio"] } })).exit).toBe(2);
  await expect(alertCommand([...closing, "superseded", "--alert", id, "--missing-thread"], { gh })).rejects.toThrow("Usage:");
  expect(reads).toBe(0);
  expect(edits).toEqual([]);
  expect((await readState()).alerts).toEqual(before.alerts);
});

test("PR reasons refuse mismatches, bad responses and lookup failures without editing", async () => {
  await notify([...alertArgs().slice(0, -1), oldHead], options());
  const [id] = Object.keys((await readState()).alerts);
  for (const [reason, gh, currentReason] of [
    ["merged", github(), undefined],
    ["closed", github("closed", true), "merged"],
    ["merged", github("closed", false), "closed"],
    ["merged", github("open", false, newHead), "superseded"],
    ["superseded", github("open", false, oldHead.toUpperCase()), undefined],
    ["merged", github("closed", true, oldHead, "https://github.com/acme/other/pull/12"), undefined],
    ["superseded", github("open", false, "invalid-sha"), undefined],
    ["closed", async () => ({ code: 1, stdout: "", stderr: "do not echo" }), undefined],
  ] as const) {
    const result = await alertCommand([...closing, reason], { gh });
    expect(result).toMatchObject({ exit: 2, out: { closed: [], refused: [{ id,
      ...(currentReason === undefined ? {} : { currentReason }),
    }] } });
    expect(JSON.stringify(result)).not.toContain("do not echo");
    expect((await readState()).alerts[id].status).toBe("open");
  }
  expect((await readAudit()).filter((entry) => entry.rule === "telegram.alert.close")).toEqual([]);
});

test("closing without an ID only closes alerts on the selected thread whose reason fits", async () => {
  const [question, approval, other, snoozed] = await withState((s) => {
    const create = (threadId: string, action: { type: "answer"; requestId: string } | { type: "approve" }) =>
      createAlert(s, { threadId, project: "studio", action, kind: action.type === "answer" ? "question" : "approval",
        fingerprint: action.type }).alert;
    const request = { type: "answer", requestId: "req-12" } as const;
    const q = create("thread-a", request);
    const a = create("thread-a", { type: "approve" });
    const b = create("thread-b", request);
    const snoozed = create("thread-a", request);
    snoozed.status = "snoozed";
    s.heldAlerts = [q.id, b.id];
    return [q, a, b, snoozed].map((alert) => alert.id);
  });
  expect((await stateCommand(["status"])).out).toMatchObject({
    openAlerts: expect.arrayContaining([{ id: question, threadId: "thread-a", kind: "question", action: "answer",
      requestId: "req-12", sentAt: expect.any(String) }]),
  });
  const result = await alertCommand([...closing, "answered", "--request", "req-12"], { now: closedAt });
  expect(result).toMatchObject({ exit: 2, out: {
    closed: [{ id: question, edited: false }, { id: snoozed, edited: false }], refused: [{ id: approval }],
  } });
  const state = await readState();
  expect(state.heldAlerts).toEqual([other]);
  expect(state.alerts[question].resolvedReason).toBe("answered");
  expect(state.alerts[approval].status).toBe("open");
  expect(state.alerts[other].status).toBe("open");
  expect(state.alerts[snoozed].resolvedReason).toBe("answered");
  expect((await alertCommand([...closing, "merged", "--alert", approval])).exit).toBe(2);
});

test.each([
  ["missing flag", "req-1", []],
  ["different ID", "req-1", ["--request", "req-2"]],
  ["blank stored ID", "", ["--request", "req-1"]],
  ["missing stored ID", undefined, ["--request", "req-1"]],
] as const)("answered refuses a %s without closing or editing", async (_case, requestId, flags) => {
  const { id } = await withState((s) => Object.assign(createAlert(s, {
    threadId: "thread-a", project: "studio", kind: "question", fingerprint: "q",
    action: requestId === undefined ? { type: "none" } : { type: "answer", requestId },
    telegramMessageId: 1,
  }).alert, { telegramKeyboard: true, telegramClosureText: true }));
  const edits: number[] = [];
  const result = await alertCommand([...closing, "answered", "--alert", id, ...flags], {
    appendAlertFooter: async (mid) => { edits.push(mid); },
  });
  expect(result.exit).toBe(2);
  expect((await readState()).alerts[id].status).toBe("open");
  expect(edits).toEqual([]);
  expect(await readAudit()).toEqual([]);
});

test("a process exit before the Telegram edit leaves a digestible closure", async () => {
  const dir = stateDir();
  await notify(alertArgs(), options());
  const [id] = Object.keys((await readState()).alerts);
  const command = join(import.meta.dir, "../../src/commands/alert.ts");
  const child = Bun.spawnSync([process.execPath, "--no-env-file", "-e", `
    import { run } from ${JSON.stringify(command)};
    await run(${JSON.stringify([...closing, "handled"])}, { appendAlertFooter: async () => process.exit(73) });
  `], { cwd: dir, env: { MYBUDDY_STATE_DIR: dir } });
  expect(child.exitCode).toBe(73);
  expect((await readState()).alerts[id].status).toBe("resolved");
  expect((await digest([], send)).out).toMatchObject({ sent: true, count: 1 });
  expect(messages[1].text).toContain(`#${id} · studio · "Add export flow" · Handled in T3 · Telegram edit status unknown`);
  expect((await digest([], send)).out).toEqual({ sent: false, count: 0 });
});

test("a digest sent during the edit does not repeat the closure when its result arrives", async () => {
  await notify(alertArgs(), options());
  const result = await alertCommand([...closing, "handled"], { appendAlertFooter: async () => { await digest([], send); } });
  expect(result.out).toMatchObject({ closed: [{ edited: true }] });
  expect(messages[1]?.text).toContain("Telegram edit status unknown");
  expect((await digest([], send)).out).toEqual({ sent: false, count: 0 });
});

test("a failed footer edit stays resolved and cannot expose Telegram text or errors", async () => {
  const args = [
    "--thread", "thread-a", "--project", "studio", "--title", "Question", "--kind", "question",
    "--ask", "Which option?", "--fingerprint", "request-12", "--action", "answer", "--request", "req-12",
  ];
  await notify(args, options());
  const [id] = Object.keys((await readState()).alerts);
  const original = messages[0].text;
  const api = createTelegramApi(async (url, request) => {
    if (url.endsWith("/editMessageReplyMarkup")) {
      return Response.json({ ok: true, result: { message_id: 1, text: original } });
    }
    expect(JSON.parse(String(request.body)).text).toContain("\n✅ Answered in T3 · ");
    return Response.json({ ok: false, description: original }, { status: 400 });
  }, () => token);
  const result = await alertCommand([...closing, "answered", "--request", "req-12"], { appendAlertFooter: api.appendAlertFooter });
  expect(result).toEqual({ exit: 0, out: { closed: [{ id, edited: false }], refused: [] } });
  expect((await readState()).alerts[id].status).toBe("resolved");
  await digest([], send);
  expect(messages[1].text).toContain(`#${id} · studio · "Question" · Answered in T3 · Telegram not edited`);
});

test("a state commit retry does not reuse an orphaned closure audit entry", async () => {
  await notify(alertArgs(), options());
  const [id] = Object.keys((await readState()).alerts);
  const entry = { threadId: "thread-a", project: "studio", saw: `Telegram alert #${id} (merge)`,
    did: "Resolved alert: handled", rule: "telegram.alert.close", outcome: "done" } as const;
  await audit(entry);
  await audit({ ...entry, rule: "dry-run", outcome: "would" });
  expect((await digest([], send)).out).toMatchObject({ count: 1 });
  expect(messages[1].text).not.toContain("Alerts closed by the sweep");
  await alertCommand([...closing, "handled"], { appendAlertFooter: async () => {} });
  expect((await digest([], send)).out).toMatchObject({ count: 1 });
  expect(messages[2].text).toContain(`#${id} · studio · "Add export flow" · Handled in T3 · Telegram edited`);
});

test("an audit append failure leaves the alert open and skips the edit", async () => {
  const dir = stateDir();
  await notify(alertArgs(), options());
  const [id] = Object.keys((await readState()).alerts);
  await writeFile(join(dir, "audit.jsonl"), "{partial");
  let edits = 0;
  await expect(alertCommand([...closing, "handled"], { appendAlertFooter: async () => { edits++; } }))
    .rejects.toThrow("Incomplete last line in audit.jsonl");
  expect((await readState()).alerts[id].status).toBe("open");
  expect(edits).toBe(0);
});

test("the digest still reads structured edit results from older audit entries", async () => {
  await notify(alertArgs(), options());
  const id = await withState((s) => {
    const [alert] = Object.values(s.alerts);
    alert.status = "resolved";
    alert.resolvedReason = "handled";
    return alert.id;
  });
  await auditAlertClosure({ threadId: "thread-a", project: "studio", saw: `Telegram alert #${id} (merge)`,
    did: "Resolved alert: handled", rule: "telegram.alert.close", outcome: "done" }, { id, edited: true });
  expect((await digest([], send)).out).toMatchObject({ count: 1 });
  expect(messages[1].text).toContain(`#${id} · studio · "Add export flow" · Handled in T3 · Telegram edited`);
});

test("quiet-hours batches are never edited, including a batch with only one delivered alert", async () => {
  const quiet = options(base, quietPolicy);
  await notify(alertArgs(), quiet);
  await notify(alertArgs("thread-b"), quiet);
  await notify(["--flush"], options(closedAt, quietPolicy));
  await notify(alertArgs("thread-c"), quiet);
  await notify([
    "--thread", "thread-d", "--project", "studio", "--title", "Question", "--kind", "question",
    "--ask", "Which option?", "--fingerprint", "request-1", "--action", "answer", "--request", "req-1",
    "--recommend", "two\nlines",
  ], quiet);
  await notify(["--flush"], options(closedAt, quietPolicy));
  const before = await readState();
  const held = Object.values(before.alerts).find((a) => a.threadId === "thread-d")!;
  expect(before.heldAlerts).toEqual([held.id]);
  expect(messages).toHaveLength(2);
  expect(messages.every(({ text }) => text.startsWith(batchHeading + "\n\n"))).toBe(true);
  const edits: number[] = [];
  const track = async (mid: number) => { edits.push(mid); };
  for (const thread of ["thread-a", "thread-b", "thread-c"]) {
    const id = Object.values(before.alerts).find((a) => a.threadId === thread)!.id;
    expect(await alertCommand(["close", "--thread", thread, "--reason", "handled"], {
      appendAlertFooter: track, removeKeyboard: track,
    })).toEqual({ exit: 0, out: { closed: [{ id, edited: false }], refused: [] } });
  }
  expect(edits).toEqual([]);
});

test("older state without closure metadata only removes existing buttons", async () => {
  const dir = stateDir();
  await notify(alertArgs(), options());
  const state = await readState();
  const [id] = Object.keys(state.alerts);
  delete state.alerts[id].telegramClosureText;
  await writeFile(join(dir, "state.json"), JSON.stringify(state));
  const removed: number[] = [];
  expect(await alertCommand([...closing, "handled"], {
    removeKeyboard: async (mid) => { removed.push(mid); },
  })).toEqual({ exit: 0, out: { closed: [{ id, edited: true }], refused: [] } });
  expect(removed).toEqual([1]);
});

test("pause blocks closure before GitHub and when it changes during the lookup", async () => {
  await notify([...alertArgs().slice(0, -1), oldHead], options());
  const [id] = Object.keys((await readState()).alerts);
  let reads = 0;
  const gh: GhRunner = async (args) => {
    reads++;
    await withState((s) => { s.paused = true; });
    return github("closed", true)(args);
  };
  const deps = { gh };
  expect(await alertCommand([...closing, "merged"], deps)).toMatchObject({ exit: 2, out: { paused: true } });
  expect(await alertCommand([...closing, "merged"], deps)).toMatchObject({ exit: 2, out: { paused: true } });
  expect(reads).toBe(1);
  expect((await readState()).alerts[id].status).toBe("open");
});

test("CLI reports partial refusal in JSON and concurrent retries cannot close twice", async () => {
  const dir = stateDir();
  const [qid, aid] = await withState((s) => [
    createAlert(s, { threadId: "thread-a", project: "studio", kind: "question",
      fingerprint: "q", action: { type: "answer", requestId: "req" } }).alert.id,
    createAlert(s, { threadId: "thread-a", project: "studio", kind: "approval",
      fingerprint: "a", action: { type: "approve" } }).alert.id,
  ]);
  const proc = Bun.spawnSync([
    process.execPath, join(import.meta.dir, "../../bin/buddy"), "alert", ...closing, "answered", "--request", "req",
  ], { cwd: dir, env: { MYBUDDY_STATE_DIR: dir } });
  expect(proc.exitCode).toBe(2);
  expect(JSON.parse(proc.stdout.toString())).toMatchObject({
    exit: 2, closed: [{ id: qid, edited: false }], refused: [{ id: aid }],
  });
  const results = await Promise.all([
    alertCommand([...closing, "handled"]),
    alertCommand([...closing, "handled"]),
  ]);
  expect(results.filter(({ out }) => JSON.stringify(out).includes(aid))).toHaveLength(1);
  expect((await readAudit()).filter((e) => e.rule === "telegram.alert.close")).toHaveLength(2);
});

test("client sends plain text to the configured chat and sets reply parameters", async () => {
  const sendMessage = createTelegramClient(async (url, request) => {
    expect(url).toBe(`https://api.telegram.org/bot${token}/sendMessage`);
    expect(request.method).toBe("POST");
    expect(JSON.parse(String(request.body))).toEqual({
      chat_id: 42, text: "<b>*plain*</b>", reply_parameters: { message_id: 8 },
    });
    return Response.json({ ok: true, result: { message_id: 19 } });
  }, () => token);
  expect(await sendMessage("<b>*plain*</b>", { replyTo: 8 })).toEqual({ messageId: 19 });
});

test("API, malformed response, and transport failures cannot expose the token", async () => {
  for (const response of [
    () => Response.json({ ok: false, description: token }, { status: 400 }),
    () => Response.json({ ok: false, description: token }),
    () => Response.json({ ok: true, result: {} }),
    () => new Response(token),
    () => { throw new Error(token); },
  ]) {
    const sendMessage = createTelegramClient(async () => response(), () => token);
    try {
      await sendMessage("text");
      throw new Error("Unexpected success");
    } catch (error) {
      expect(String(error)).toStartWith("Error: Telegram sendMessage failed");
      expect(String(error)).not.toContain(token);
    }
  }
});

test("suppresses concurrent duplicates, sends one four-hour reminder, and supersedes a changed fingerprint", async () => {
  const dir = stateDir();
  const results = await Promise.all([
    notify(alertArgs(), options()),
    notify(alertArgs(), options()),
  ]);
  const state = await readState();
  const [id] = Object.keys(state.alerts);
  expect(results.map(({ out }) => out)).toContainEqual({ alertId: id, sent: true, deduped: false, held: false });
  expect(results.map(({ out }) => out)).toContainEqual({ alertId: id, sent: false, deduped: true, held: false });
  const original = messages[0].text;
  expect(original).toStartWith(`#${id} · studio · "Add export flow"\nWants to merge PR #12.\nRecommend: merge.\nReply:`);
  expect(state.alerts[id].action).toEqual({
    type: "merge", prUrl: "https://github.com/acme/studio/pull/12", headSha: "head-sha",
  });
  const code = codeFrom(original);
  expect(verifyAlertCode(state, id, code)).toBe(true);
  expect(JSON.stringify(results)).not.toContain(code);
  for (const name of ["state.json", "audit.jsonl"]) {
    expect(await readFile(join(dir, name), "utf8")).not.toContain(code);
  }
  const later = (hours: number) => options(new Date(base.getTime() + hours * 3600000));
  await notify(alertArgs(), later(3.999));
  expect(messages).toHaveLength(1);
  await notify(alertArgs(), later(4));
  expect(messages[1]).toMatchObject({ text: expect.stringContaining("Reminder"), replyTo: 1 });
  await notify(alertArgs(), later(8));
  expect(messages).toHaveLength(2);
  expect(verifyAlertCode(await readState(), id, code)).toBe(true);
  await notify(alertArgs("thread-a", "head-b"), later(8));
  expect(messages).toHaveLength(3);
  expect((await readState()).alerts[id].status).toBe("resolved");
  expect(parseUpdate(update("y", original, 1), await readState()).verb).toBe("unknown");
});

const answerArgs = (thread: string, fingerprint: string, requestId = "req-a") => [
  "--thread", thread, "--project", "studio", "--title", "Pick an option",
  "--kind", "question", "--ask", "Which option?", "--fingerprint", fingerprint,
  "--action", "answer", "--request", requestId,
];

test.each(["open", "snoozed"] as const)("reuses the answer alert when its fingerprint changes (status=%s)", async (status) => {
  await notify(answerArgs("thread-a", "first"), options());
  const [id] = Object.keys((await readState()).alerts);
  const later = (hours: number) => options(new Date(base.getTime() + hours * 3_600_000));
  const dueAt = status === "snoozed" ? 6 : 4;
  if (status === "snoozed") {
    await withState((s) => {
      s.alerts[id].status = status;
      s.alerts[id].snoozeUntil = later(dueAt).now.toISOString();
    });
  }

  const before = await readState();
  const repeat = answerArgs("thread-a", "rephrased");
  expect((await notify(repeat, later(dueAt - 1))).out)
    .toEqual({ alertId: id, sent: false, deduped: true, held: false });
  expect(messages).toHaveLength(1);
  expect(await readState()).toEqual(before);
  expect((await notify(repeat, later(dueAt))).out)
    .toEqual({ alertId: id, sent: true, deduped: true, held: false });
  expect(messages[1]).toEqual({ text: `Reminder for #${id}. Reply to the original alert above.`, replyTo: 1 });
  await notify(repeat, later(dueAt + 4));
  expect(messages).toHaveLength(2);
  expect(Object.keys((await readState()).alerts)).toEqual([id]);
});

test("request matching is scoped to the thread and does not suppress a new request", async () => {
  await notify(answerArgs("thread-a", "first"), options());
  await notify(answerArgs("thread-b", "second"), options());
  await notify(answerArgs("thread-a", "third", "req-b"), options());

  expect(messages).toHaveLength(3);
  const alerts = Object.values((await readState()).alerts);
  expect(alerts.find((a) => a.fingerprint === "first")?.status).toBe("resolved");
  expect(alerts.filter((a) => a.status === "open").map((a) => [a.threadId, a.action])).toEqual([
    ["thread-b", { type: "answer", requestId: "req-a" }],
    ["thread-a", { type: "answer", requestId: "req-b" }],
  ]);
});

test("a refused ph-orch relay explains that approval was not passed to the lead", async () => {
  await notify(alertArgs(), options());
  const file = join(stateDir(), "decision.json");
  const original = messages[0].text;
  await writeFile(file, JSON.stringify(update("y", original, 1)));
  const result = await inbound(["--update-file", file], {
    send,
    gate: async () => ({ exit: 2, out: {
      phOrch: true, mode: "human", allowed: false, merged: false,
      reasons: ["dry run: did not relay merge approval"],
    } }),
  });

  expect(result).toEqual({ exit: 2, out: {
    reply: "Merge approval was not passed to the lead — dry run: did not relay merge approval.",
    next: { type: "none" },
  } });
  expect(messages).toHaveLength(1);
  expect(Object.values((await readState()).alerts)[0].status).toBe("open");
});

test("holds non-urgent alerts, drops a superseded held alert, and flushes one actionable batch", async () => {
  const quiet = options(base, quietPolicy);
  await notify(alertArgs(), quiet);
  await notify(alertArgs("thread-a", "head-b"), quiet);
  await notify(alertArgs("thread-b", "head-b"), quiet);
  await notify([...alertArgs("urgent", "urgent"), "--urgent"],
    options(new Date("2026-11-22T06:59:00Z"), quietPolicy));
  expect(messages).toHaveLength(1);
  expect((await readState()).heldAlerts).toHaveLength(2);
  await notify(["--flush"], quiet);
  expect(messages).toHaveLength(1);
  const after = options(new Date("2026-11-22T07:00:00Z"), quietPolicy);
  await notify(["--flush"], after);
  await notify(["--flush"], after);
  expect(messages).toHaveLength(2);
  const state = await readState();
  expect(state.heldAlerts).toEqual([]);
  const batch = messages[1].text;
  expect(parseUpdate(update("y", batch, 2), state).verb).toBe("unknown");
  for (const alert of Object.values(state.alerts).filter((a) => a.telegramMessageId === 2)) {
    const parsed = parseUpdate(update(`#${alert.id} y`, batch, 2), state);
    expect(parsed).toMatchObject({ alertId: alert.id, verb: "yes" });
    expect(verifyAlertCode(state, alert.id, parsed.code!)).toBe(true);
  }
});

test("a refused send preserves the current alert and is retryable", async () => {
  await notify(alertArgs(), options());
  const failure = { ...options(), send: async () => { throw new Error("Telegram sendMessage failed"); } };
  await expect(notify(alertArgs("thread-a", "head-b"), failure)).rejects.toThrow("sendMessage failed");
  expect(Object.values((await readState()).alerts).map((a) => [a.fingerprint, a.status])).toEqual([["head-a", "open"]]);
  await notify(alertArgs("thread-a", "head-b"), options());
  expect(messages).toHaveLength(2);
});

test("plain confirmation creates no alert and ignores quiet hours", async () => {
  expect(await notify(["--text", "Done"], options(base, quietPolicy))).toEqual({
    exit: 0, out: { messageId: 1 },
  });
  expect(messages).toEqual([{ text: "Done" }]);
  expect((await readState()).alerts).toEqual({});
});

const urgentText = "Urgent: sweep failed";
const urgentAt = (minutes: number, text = urgentText) =>
  notify(["--text", text], options(new Date(base.getTime() + minutes * 60_000), quietPolicy));

test("ordinary texts always send verbatim, even when state is corrupt", async () => {
  const dir = stateDir();
  await writeFile(join(dir, "state.json"), "{");
  for (const text of ["Done", " Urgent: leading space", "urgent: lowercase"]) {
    for (let i = 0; i < 2; i++) {
      const messageId = messages.length + 1;
      expect(await urgentAt(i, text)).toEqual({ exit: 0, out: { messageId } });
      expect(messages.at(-1)).toEqual({ text });
    }
  }
  expect(messages).toHaveLength(6);
});

test("urgent text sends while paused and reports repeats on the 60-minute boundary", async () => {
  const dir = stateDir();
  await writeFile(join(dir, "state.json"), JSON.stringify({ paused: true, threads: {}, alerts: {}, heldAlerts: [] }));
  expect(await urgentAt(0)).toEqual({ exit: 0, out: { messageId: 1 } });
  for (const [minutes, repeats] of [[10, 1], [59, 2]]) {
    expect(await urgentAt(minutes)).toEqual({ exit: 0, out: { sent: false, suppressed: true, repeats } });
  }
  expect(await urgentAt(60)).toEqual({ exit: 0, out: { messageId: 2 } });
  expect((await readState()).recentUrgentTexts?.[0].suppressed).toBe(0);
  await urgentAt(120);
  expect(messages).toEqual([
    { text: urgentText },
    { text: urgentText + " (repeated 2 times since 00:00 UTC)" },
    { text: urgentText },
  ]);
  expect((await readState()).paused).toBe(true);
});

test("different urgent texts send immediately and the oldest hash is evicted at 20", async () => {
  const dir = stateDir();
  for (let i = 0; i < 21; i++) await urgentAt(i, urgentText + i);
  expect(messages).toHaveLength(21);
  expect((await readState()).recentUrgentTexts).toHaveLength(20);
  expect(await readFile(join(dir, "state.json"), "utf8")).not.toContain(urgentText);
  expect((await urgentAt(21, urgentText + 1)).out).toMatchObject({ suppressed: true });
  expect((await urgentAt(22, urgentText + 0)).out).toEqual({ messageId: 22 });
});

test("overlapping copies of an urgent text send once", async () => {
  const results = await Promise.all([urgentAt(0), urgentAt(0)]);
  expect(results.map(({ out }) => out)).toContainEqual({ sent: false, suppressed: true, repeats: 1 });
  expect(messages).toEqual([{ text: urgentText }]);
});

test("a repeat remains deliverable when its suffix would exceed Telegram's limit", async () => {
  const text = urgentText.padEnd(TELEGRAM_TEXT_LIMIT, "!");
  await urgentAt(0, text);
  await urgentAt(30, text);
  await urgentAt(60, text);
  expect(messages).toEqual([{ text }, { text }]);
});

test("a corrupt state does not stop urgent delivery or get overwritten", async () => {
  const dir = stateDir();
  const path = join(dir, "state.json");
  await writeFile(path, "{");
  expect(await urgentAt(0)).toEqual({ exit: 0, out: { messageId: 1 } });
  expect(messages).toEqual([{ text: urgentText }]);
  expect(await readFile(path, "utf8")).toBe("{");
});

test("a failed state write after delivery does not send twice", async () => {
  const dir = stateDir();
  const sendAndBlockSave: SendMessage = async (text) => {
    await mkdir(join(dir, "state.json"));
    return send(text);
  };
  expect(await notify(["--text", urgentText], { send: sendAndBlockSave })).toEqual({
    exit: 0, out: { messageId: 1 },
  });
  expect(messages).toEqual([{ text: urgentText }]);
});

test("an unsavable suppression count falls back to delivery", async () => {
  await urgentAt(0);
  // Force state validation to reject the next increment.
  await withState((s) => { s.recentUrgentTexts![0].suppressed = Number.MAX_SAFE_INTEGER; });
  expect(await urgentAt(1)).toEqual({ exit: 0, out: { messageId: 2 } });
  expect(messages).toEqual([{ text: urgentText }, { text: urgentText }]);
});

test("a rejected urgent delivery is not retried or recorded", async () => {
  let attempts = 0;
  const fail: SendMessage = async () => { attempts++; throw new Error("sendMessage failed"); };
  await expect(notify(["--text", urgentText], { ...options(), send: fail })).rejects.toThrow("sendMessage failed");
  expect(attempts).toBe(1);
  expect(await urgentAt(0)).toEqual({ exit: 0, out: { messageId: 1 } });
});

test("approve, answer and default attention actions persist with only their relevant fields", async () => {
  for (const [thread, actionArgs, action] of [
    ["approve", ["--action", "approve"], { type: "approve" }],
    ["answer", ["--action", "answer", "--request", "request-1"], { type: "answer", requestId: "request-1" }],
    ["attention", [], { type: "none" }],
  ] as const) {
    const args = alertArgs(thread, thread).slice(0, 14);
    args[7] = "attention";
    await notify([...args, ...actionArgs], options());
    expect(Object.values((await readState()).alerts).find((a) => a.threadId === thread)?.action).toEqual(action);
  }
});

test("digest includes only new would entries and retains the cursor on failed sends", async () => {
  const entry = { saw: "new work", did: "Would approve", rule: "dry-run", outcome: "would" } as const;
  await digest([], send);
  expect(messages).toHaveLength(0);
  await auditGate({ saw: "acme/studio#12 @ abc1234 +4/-2, checks 2/2",
    did: "merged (squash) (attempt fixture)", rule: "merge:auto", outcome: "done" });
  await auditGate({ saw: "merge attempt for acme/studio#13", did: "relayed merge approval to the lead",
    rule: "merge:human alert a001", outcome: "done" }, "merge");
  expect((await digest([], send)).out).toEqual({ sent: false, count: 0 });
  await audit(entry);
  await expect(digest([], async () => { throw new Error("send failed"); })).rejects.toThrow("send failed");
  await Promise.all([digest([], send), digest([], send)]);
  expect(messages).toHaveLength(1);
  expect(messages[0].text).toContain("Would approve");
  expect(messages[0].text).toContain("Merge green lights — today so far: 2 (1 by policy, 1 approved by you); yesterday: 0");
  expect(messages[0].text).toContain("Excludes merges approved directly in T3 threads or by free-text Telegram replies.");
  await audit({ ...entry, did: "Would answer" });
  await digest([], send);
  expect(messages).toHaveLength(2);
  expect(messages[1].text).toContain("Would answer");
  expect(messages[1].text).not.toContain("Would approve");
  expect(messages[1].text).toContain("today so far: 2");
  expect((await readAudit()).filter((e) => e.outcome === "would")).toHaveLength(2);
});

test("parser maps commands and approval aliases, preserves relay text, and uses codes only from reply-to", async () => {
  const { alert, code } = await withState((s) => createAlert(s, {
    threadId: "thread-a", project: "studio", kind: "attention", action: { type: "none" }, fingerprint: "x", telegramMessageId: 7,
  }));
  const s = await readState();
  const original = `#${alert.id} · studio · title\nask\nref: ${code}`;
  for (const word of ["y", "yes", "approve", "merge", "OK"]) {
    expect(parseUpdate(update(word, original, 7), s)).toEqual({ fromUserId: 42, text: word, alertId: alert.id, code, verb: "yes" });
    expect(parseUpdate(update(`#${alert.id} ${word}`), s)).toEqual({ fromUserId: 42, text: word, alertId: alert.id, verb: "yes" });
  }
  for (const word of ["n", "no", "deny"]) expect(parseUpdate(update(`#${alert.id} ${word}`), s).verb).toBe("no");
  for (const [word, minutes] of [["snooze 2h", 120], ["snooze 30m", 30]] as const) {
    expect(parseUpdate(update(word, original, 7), s)).toMatchObject({ verb: "snooze", snoozeMinutes: minutes });
  }
  for (const [word, verb] of [["/status", "status"], ["/pause", "pause"], ["/resume", "resume"],
    ["/dryrun on", "dryrun_on"], ["/dryrun off", "dryrun_off"], ["ordinary text", "unknown"]] as const) {
    expect(parseUpdate(update(word), s).verb).toBe(verb);
  }
  expect(parseUpdate(update(`#${alert.id} Ship it\nWith details`), s)).toMatchObject({ verb: "relay", text: "Ship it\nWith details" });
  expect(parseUpdate(update("ordinary text", "unrelated reply"), s).verb).toBe("unknown");
  expect(parseUpdate(update("a000 y"), s).verb).toBe("unknown");
  s.alerts[alert.id].status = "resolved";
  expect(parseUpdate(update("y", original, 7), s)).toEqual({ fromUserId: 42, text: "y", verb: "unknown" });
});

test("parser throws NotFromOwner for a non-message or a different sender", async () => {
  const s = await readState();
  expect(() => parseUpdate({ edited_message: update("/pause").message }, s)).toThrow(NotFromOwner);
  expect(() => parseUpdate({ message: { ...update("/pause").message, from: { id: 43 } } }, s)).toThrow(NotFromOwner);
  expect(() => parseUpdate(null, s)).toThrow(NotFromOwner);
});

async function approvalFixture(telegramMessageId?: number) {
  const { alert, code } = await withState((s) => createAlert(s, {
    threadId: "thread-a", project: "studio", kind: "approval", action: { type: "approve" },
    fingerprint: "pending", telegramMessageId,
  }));
  return { id: alert.id, original: `#${alert.id} · studio · title\nref: ${code}`, state: await readState() };
}

test("standalone thumbs match yes and no with optional skin tone and presentation selector", async () => {
  const { id, original, state } = await approvalFixture(7);
  for (const [thumb, verb] of [["👍", "yes"], ["👎", "no"]] as const) {
    for (const tone of ["", "🏻", "🏼", "🏽", "🏾", "🏿"]) {
      for (const selector of ["", "\uFE0E", "\uFE0F"]) {
        const text = thumb + tone + selector;
        expect(parseUpdate(update(` \t${text}\n`, original, 7), state))
          .toMatchObject({ text, alertId: id, verb });
        expect(parseUpdate(update(`#${id} ${text}`), state))
          .toEqual({ fromUserId: 42, text, alertId: id, verb });
      }
    }
    expect(parseUpdate(update(thumb), state).verb).toBe("unknown");
  }
  for (const text of ["👍 but rename it first", "no 👎", "👍 👎", "👍👍", "👍🏻🏿", "👌", "✅", "❌"]) {
    expect(parseUpdate(update(text, original, 7), state)).toMatchObject({ text, verb: "relay" });
    expect(parseUpdate(update(text), state).verb).toBe("unknown");
  }
});

test("the owner replying in a group with a colliding message id is rejected", async () => {
  const { id, state } = await approvalFixture(7);
  const spoofed = update("y", `#${id} · studio · harmless\nref: ${"0".repeat(32)}`, 7).message;
  const group = { ...spoofed, chat: { id: -100123, type: "supergroup" }, reply_to_message: {
    ...spoofed.reply_to_message, from: { id: 123, is_bot: false },
  } };
  expect(() => parseUpdate({ message: group }, state)).toThrow(NotFromOwner);
  const { chat, ...withoutChat } = spoofed;
  expect(() => parseUpdate({ message: withoutChat }, state)).toThrow(NotFromOwner);
});

test("a non-bot or unverifiable reply contributes neither an alert id nor a code", async () => {
  const { original, state } = await approvalFixture(7);
  const reply = update("y", original, 7).message;
  const unknown = { fromUserId: 42, text: "y", verb: "unknown" } as const;
  for (const from of [{ id: 99, is_bot: false }, undefined]) {
    expect(parseUpdate({ message: { ...reply, reply_to_message: { ...reply.reply_to_message, from } } }, state))
      .toEqual(unknown);
  }
  expect(parseUpdate(update("y", original, 8), state)).toEqual(unknown);
  expect(parseUpdate(update("y", original), state)).toEqual(unknown);
});

test("a reply to an alert without a stored Telegram id contributes neither an alert id nor a code", async () => {
  const { original, state } = await approvalFixture();
  expect(parseUpdate(update("y", original, 7), state)).toEqual({ fromUserId: 42, text: "y", verb: "unknown" });
});

test("commands take precedence over reply, typed id and alert state", async () => {
  const { id, original, state } = await approvalFixture(7);
  for (const [text, verb] of [["/status", "status"], ["/pause", "pause"], ["/resume", "resume"],
    ["/dryrun on", "dryrun_on"], ["/dryrun off", "dryrun_off"]] as const) {
    const expected = { fromUserId: 42, text, verb };
    expect(parseUpdate(update(text, original, 7), state)).toEqual({ ...expected, alertId: id, code: original.slice(-32) });
    expect(parseUpdate(update(`#${id} ${text}`), state)).toEqual(expected);
    expect(parseUpdate(update(`#${id} ${text}`, original, 8), state)).toEqual(expected);
    expect(parseUpdate(update(`#a41 ${text}`), state)).toEqual(expected);
  }
});

const slashCases = [
  ["/pause@botname", "pause"],
  ["/dryrun  on", "dryrun_on"],
  ["/dryrun", "unknown"],
  ["/status please", "unknown"],
  ["  /DRYRUN@MyBuddy_Bot\t OFF  ", "dryrun_off"],
  ["/dryrun maybe", "unknown"],
  ["/unexpected", "unknown"],
] as const;

test.each(slashCases)("slash input %s stays on the command path", async (text, verb) => {
  const { id, original, state } = await approvalFixture(7);
  const prefixed = `#${id} ${text}`;
  const trimmed = text.trim();
  expect(parseUpdate(update(text), state)).toEqual({ fromUserId: 42, text: trimmed, verb });
  const proof = verb === "unknown" ? {} : { alertId: id, code: original.slice(-32) };
  expect(parseUpdate(update(text, original, 7), state)).toEqual({ fromUserId: 42, text: trimmed, verb, ...proof });
  for (const input of [update(prefixed), update(prefixed, original, 7)]) {
    const expectedText = verb === "unknown" ? prefixed.trim() : trimmed;
    const replyProof = input.message.reply_to_message ? proof : {};
    expect(parseUpdate(input, state)).toEqual({ fromUserId: 42, text: expectedText, verb, ...replyProof });
  }
});

test.each(["forward_origin", "forward_from", "forward_from_chat", "forward_from_message_id",
  "forward_date", "via_bot"])("messages with %s cannot act as owner instructions", async (field) => {
  const { id, original, state } = await approvalFixture(7);
  for (const text of [`#${id} y`, "/pause"]) {
    const { message } = update(text, original, 7);
    expect(parseUpdate({ message: { ...message, [field]: null } }, state))
      .toEqual({ fromUserId: 42, text, verb: "unknown" });
  }
});

test.each([false, true])("normal CLI output keeps alert codes private when send fails: %s", async (reject) => {
  const dir = stateDir();
  const cli = join(import.meta.dir, "../../src/cli.ts");
  const script = `
    import { main } from ${JSON.stringify(cli)};
    globalThis.fetch = async (_url, req) => {
      const { text } = JSON.parse(req.body);
      if (!/\\nref: [a-f0-9]{32}$/.test(text)) return new Response(null, { status: 500 });
      if (${reject}) throw new Error(text);
      return Response.json({ ok: true, result: { message_id: 42 } });
    };
    await main(${JSON.stringify(["notify", ...alertArgs()])});
  `;
  const child = Bun.spawn([process.execPath, "--no-env-file", "-e", script], {
    cwd: dir,
    env: { MYBUDDY_STATE_DIR: dir, TELEGRAM_BOT_TOKEN: token },
    stdout: "pipe", stderr: "pipe",
  });
  const [exit, stdout, stderr] = await Promise.all([
    child.exited, new Response(child.stdout).text(), new Response(child.stderr).text(),
  ]);
  expect(exit).toBe(reject ? 1 : 0);
  expect(stderr).toBe("");
  expect(stdout).not.toMatch(/[a-f0-9]{32}/);
  expect(JSON.parse(stdout)).toEqual(reject
    ? { exit: 1, error: "Telegram sendMessage failed" }
    : { exit: 0, alertId: expect.any(String), sent: true, deduped: false, held: false });
});

test("a failed flush retains the queue and overflow is flushed on the next call", async () => {
  for (const thread of ["one", "two", "three", "four"]) {
    const args = alertArgs(thread, thread);
    args[9] = "x".repeat(2000);
    args[11] = "y".repeat(500);
    await notify(args, options(base, quietPolicy));
  }
  const after = options(new Date("2026-11-22T07:00:00Z"), quietPolicy);
  await expect(notify(["--flush"], { ...after, send: async () => { throw new Error("failed"); } })).rejects.toThrow("failed");
  expect((await readState()).heldAlerts).toHaveLength(4);
  await notify(["--flush"], after);
  expect(messages).toHaveLength(1);
  expect(messages[0].text.length).toBeLessThanOrEqual(4096);
  expect((await readState()).heldAlerts).toHaveLength(1);
  await notify(["--flush"], after);
  const s = await readState();
  expect(s.heldAlerts).toEqual([]);
  const original = messages[1].text;
  expect(parseUpdate(update("y", original, 1), s).verb).toBe("unknown");
  expect(parseUpdate(update("y", original, 2), s).verb).toBe("yes");
});

test("a snoozed alert remains deduplicated and receives its pending reminder after expiration", async () => {
  await notify(alertArgs(), options());
  await withState((s) => {
    const alert = Object.values(s.alerts)[0];
    alert.status = "snoozed";
    alert.snoozeUntil = new Date("2026-11-22T06:00:00Z").toISOString();
  });
  await notify(alertArgs(), options(new Date("2026-11-22T05:00:00Z")));
  expect(messages).toHaveLength(1);
  await notify(alertArgs(), options(new Date("2026-11-22T06:00:00Z")));
  expect(messages).toHaveLength(2);
  expect(Object.values((await readState()).alerts)[0]).toMatchObject({ status: "open", remindedAt: "2026-11-22T06:00:00.000Z" });
});

async function seedAudit(entries: AuditDecision[]) {
  const dir = stateDir();
  const lines = entries.map((entry) => JSON.stringify({
    ...entry, id: crypto.randomUUID(), at: base.toISOString(), origin: "agent",
  }));
  await writeFile(join(dir, "audit.jsonl"), lines.join("\n") + "\n");
}

test("a digest counts overflow once and catches up even when the next audit batch is large", async () => {
  const entry = { saw: "x".repeat(700) + "\nsecond line", did: "Would act", rule: "dry-run", outcome: "would" } as const;
  await seedAudit(Array.from({ length: 30 }, (_, i) => ({ ...entry, did: `Decision ${i}.` })));
  await expect(digest([], send)).resolves.toMatchObject({ out: { sent: true, count: 30 } });
  await digest([], send);
  expect(messages).toHaveLength(1);
  const lines = messages[0].text.split("\n");
  const listed = lines.slice(3, -1);
  expect(messages[0].text.length).toBeLessThanOrEqual(4096);
  expect(listed).toHaveLength(19);
  expect(listed.every((line) => line.startsWith("• ") && line.length <= 202)).toBe(true);
  expect(lines.at(-1)).toBe("…and 11 more");

  await audit({ ...entry, did: "New decision" });
  await digest([], send);
  expect(messages).toHaveLength(2);
  expect(messages[1].text).toContain("New decision");
  expect(messages[1].text).not.toContain("Decision ");
  expect(messages[1].text).not.toContain("…and");
});

test("a snoozed alert is listed and can close before its reminder is due", async () => {
  await notify(alertArgs(), options());
  const [id] = Object.keys((await readState()).alerts);
  await withState((s) => {
    s.alerts[id].status = "snoozed";
    s.alerts[id].snoozeUntil = "2026-11-22T06:00:00Z";
  });
  expect((await stateCommand(["status"])).out).toMatchObject({ openAlerts: [{ id }] });
  expect((await alertCommand([...closing, "answered", "--request", "req-1"])).exit).toBe(2);
  await alertCommand([...closing, "handled"], { appendAlertFooter: async () => {} });
  await notify(["--flush"], options(closedAt));
  expect(messages).toHaveLength(1);
});

test("a mixed digest bounds closures, ignores owner resolutions, and retries both sections", async () => {
  const [legacy, owner] = await withState((s) => {
    const alerts = Array.from({ length: 24 }, () => createAlert(s, {
      threadId: "thread-a", project: " Long project ".repeat(20), kind: "attention",
      action: { type: "none" }, fingerprint: "fixture",
    }));
    for (const { alert, code } of alerts) {
      Object.assign(alert, { title: `${code}\n${alert.codeHash}\n${"😀".repeat(180)}` });
    }
    Object.assign(alerts[0].alert, { status: "resolved", resolvedReason: "handled" });
    alerts[1].alert.status = "resolved";
    return [alerts[0], alerts[1]];
  });
  const legacyEntry = { threadId: legacy.alert.threadId, project: legacy.alert.project,
    saw: `Telegram alert #${legacy.alert.id} (attention)`, did: "Resolved alert: handled",
    rule: "telegram.alert.close", outcome: "done" } as const;
  await seedAudit([
    legacyEntry,
    { ...legacyEntry, saw: `Telegram alert #${owner.alert.id} (attention)` },
    ...Array.from({ length: 30 }, () => ({
      ...legacyEntry, project: "studio", rule: "dry-run", outcome: "would" as const,
      did: `Would act ${legacy.code} ${legacy.alert.codeHash} ${"x".repeat(300)}`,
    })),
  ]);
  await alertCommand([...closing, "handled"]);
  await expect(digest([], async () => { throw new Error("send failed"); })).rejects.toThrow("send failed");
  expect((await digest([], send)).out).toMatchObject({ sent: true, count: 53 });
  const { text } = messages[0];
  const closureSection = text.split("Dry-run decisions")[0];
  expect(text.length).toBeLessThanOrEqual(4096);
  expect(closureSection.match(/^• #/gm)).toHaveLength(20);
  expect(closureSection).toContain("…and 3 more");
  expect(closureSection).toContain("Telegram edit status unknown");
  expect(closureSection).not.toContain(`#${owner.alert.id}`);
  expect(text.match(/[0-9a-f]{32}/gi)).toBeNull();
  expect(text).toContain("Would act");
  expect((await digest([], send)).out).toMatchObject({ sent: false, count: 0 });
});

test("a digest with 20 full-width closures and dry-run overflow fits Telegram", async () => {
  const reason = alertCloseReasons.reduce((longest, candidate) =>
    alertCloseLabels[candidate].length > alertCloseLabels[longest].length ? candidate : longest);
  const project = "p".repeat(80);
  const title = "t".repeat(100);
  const closures = await withState((s) => Array.from({ length: 20 }, () => {
    const { alert } = createAlert(s, {
      threadId: "thread-a", project, kind: "attention",
      action: { type: "none" }, fingerprint: "fixture",
    });
    alert.title = title;
    alert.status = "resolved";
    alert.resolvedReason = reason;
    return {
      threadId: alert.threadId, project, saw: `Telegram alert #${alert.id} (attention)`,
      did: `Resolved alert: ${reason}`, rule: "telegram.alert.close", outcome: "done" as const,
    };
  }));
  const decision = { did: "Would log", rule: "dry-run", outcome: "would" } as const;
  await seedAudit([
    ...closures,
    { ...decision, saw: "Decision is awaiting review" },
    ...Array.from({ length: 29 }, () => ({ ...decision, saw: "x".repeat(300) })),
  ]);

  expect((await digest([], send)).out).toMatchObject({ sent: true, count: 50 });
  expect(messages).toHaveLength(1);
  const { text } = messages[0];
  expect(text.length).toBeLessThanOrEqual(TELEGRAM_TEXT_LIMIT);
  const [closureSection, decisions] = text.split("\nDry-run decisions\n");
  const closureRows = closureSection.split("\n").filter((line) => line.startsWith("• #"));
  expect(closureRows).toHaveLength(20);
  const closureDetails = ` · ${"p".repeat(43)}… · "${"t".repeat(69)}…" · ${alertCloseLabels[reason]} · Telegram edit status unknown`;
  expect(closureRows.every((row) => row.endsWith(closureDetails))).toBe(true);
  expect(decisions.split("\n")).toEqual([
    `• ${base.toISOString()} Would log (dry-run). Decision is awaiting review`,
    "…and 29 more",
  ]);
});

test("delivery is retained if the audit append fails", async () => {
  const dir = stateDir();
  await writeFile(join(dir, "audit.jsonl"), "{partial");
  await expect(notify(alertArgs(), options())).rejects.toThrow("Incomplete last line in audit.jsonl");
  const state = await readState();
  expect(Object.values(state.alerts)[0].telegramMessageId).toBe(1);
  await notify(alertArgs(), options());
  expect(messages).toHaveLength(1);
});

test("the sweep flush sends the due reminder even when it skips an unchanged thread", async () => {
  await notify(alertArgs(), options());
  const due = options(new Date("2026-11-22T04:00:00Z"));
  await notify(["--flush"], due);
  await notify(["--flush"], due);
  expect(messages).toHaveLength(2);
  expect(messages[1]).toMatchObject({ text: expect.stringContaining("Reminder"), replyTo: 1 });
});

test("only a leading hash can introduce a typed alert id", async () => {
  const { id, original, state } = await approvalFixture(7);
  expect(parseUpdate(update("add /tmp/foo to the allowlist", original, 7), state))
    .toMatchObject({ verb: "relay", alertId: id, text: "add /tmp/foo to the allowlist" });
  expect(parseUpdate(update(`${id} y`), state).verb).toBe("unknown");
  expect(parseUpdate(update(`#${id} y`), state).verb).toBe("yes");
});

const approve = { text: "Approve", callback_data: "y" } as const;
const decline = { text: "Decline", callback_data: "n" } as const;

test("Telegram API uses the inline keyboard, callback answer and markup removal payloads", async () => {
  const requests: [string, unknown][] = [];
  const api = createTelegramApi(async (url, request) => {
    const method = url.split("/").at(-1)!;
    requests.push([method, JSON.parse(String(request.body))]);
    return Response.json({ ok: true, result: method === "answerCallbackQuery" ? true : { message_id: 1 } });
  }, () => token);
  await api.sendMessage("Alert", { keyboard: [[approve, decline]] });
  await api.answerCallback("query", "Received");
  await api.removeKeyboard(1);
  expect(requests).toEqual([
    ["sendMessage", { chat_id: 42, text: "Alert", reply_markup: { inline_keyboard: [[approve, decline]] } }],
    ["answerCallbackQuery", { callback_query_id: "query", text: "Received" }],
    ["editMessageReplyMarkup", { chat_id: 42, message_id: 1, reply_markup: { inline_keyboard: [] } }],
  ]);
});

test("single alerts get only actionable buttons and superseding removes the old keyboard after commit", async () => {
  const removed: number[] = [];
  const deps = {
    ...options(),
    removeKeyboard: async (messageId: number) => {
      const old = Object.values((await readState()).alerts).find((a) => a.telegramMessageId === messageId);
      expect(old?.status).toBe("resolved");
      removed.push(messageId);
      throw new Error("Telegram edit unavailable");
    },
  };
  await notify(alertArgs(), deps);
  await notify(alertArgs("thread-a", "head-b"), deps);
  const question = ["--thread", "question", "--project", "studio", "--title", "Question",
    "--kind", "question", "--ask", "Choose one", "--fingerprint", "question", "--action", "answer", "--request", "r"];
  await notify(question, deps);
  const status = ["--thread", "mybuddy:status", "--project", "mybuddy", "--title", "Status",
    "--kind", "attention", "--ask", "Status", "--recommend", "Confirm", "--fingerprint", "status", "--urgent"];
  await notify(status, deps);
  expect(messages.map((message) => message.keyboard)).toEqual([
    [[approve, decline]], [[approve, decline]], [[decline]], undefined,
  ]);
  expect(removed).toEqual([1]);
  for (const { text, keyboard } of messages) {
    expect(JSON.stringify(keyboard ?? [])).not.toContain(codeFrom(text));
  }
});

test("quiet-hours batches and reminders have no buttons, while a single flushed alert has buttons", async () => {
  const quiet = options(base, quietPolicy);
  const later = (hour: string) => options(new Date(`2026-11-22T${hour}:00:00Z`), quietPolicy);
  await notify(alertArgs("thread-a"), quiet);
  await notify(alertArgs("thread-b"), quiet);
  await notify(["--flush"], later("07"));
  await notify(["--flush"], later("11"));
  expect(messages.map((message) => message.keyboard)).toEqual([undefined, undefined]);
  await notify(alertArgs("thread-c"), quiet);
  await notify(["--flush"], later("07"));
  expect(messages.at(-1)?.keyboard).toEqual([[approve, decline]]);
});

test.each([false, true])("owner-only alert needs no reply after delivery (held=%s)", async (held) => {
  const args = ["--thread", "owner", "--project", "studio", "--title", "Publish package",
    "--kind", "attention", "--ask", "Publish from your account", "--fingerprint", "publish"];
  const deps = options(base, held ? quietPolicy : policy);
  const afterQuiet = options(new Date("2026-11-22T07:00:00Z"), quietPolicy);
  await notify([...args, "--recommend", "Publish the package."], deps);
  await notify([...args, "--owner-only"], deps);
  if (held) {
    expect(messages).toHaveLength(0);
    await notify(alertArgs(), deps);
    await notify(["--flush"], afterQuiet);
  }
  const sent = messages.at(-1)!;
  const messageId = messages.length;
  const reply = "Only you can do this. No reply is needed; Mybuddy will not relay it.";
  expect(sent.text.endsWith(reply)).toBe(true);
  expect(sent.text).not.toContain("ref:");
  expect(sent.keyboard).toBeUndefined();
  const id = sent.text.split(" ")[0].slice(1);
  expect((await readState()).alerts[id]).toMatchObject({ ownerOnly: true, status: "open", telegramMessageId: messageId });
  const message = update("y", sent.text, messageId);
  const file = join(stateDir(), "decision.json");
  for (const input of [message, update("Please publish it", sent.text, messageId), { callback_query: {
    id: "tap", from: { id: 42 }, data: "y", message: { ...message.message.reply_to_message, chat: { id: 42 } },
  } }]) {
    await writeFile(file, JSON.stringify(input));
    expect(await inbound(["--update-file", file], { send, answerCallback: async (_, text) => {
      expect(text).toBe("Owner-only alert");
    } })).toEqual({ exit: 2, out: { reply, next: { type: "none" } } });
    expect((await readAudit()).at(-1)).toMatchObject({ rule: "inbound.owner_only", outcome: "refused" });
  }
  expect((await readState()).alerts[id].status).toBe("open");
  await notify([...args, "--owner-only"], options(closedAt));
  expect(messages).toHaveLength(messageId);
});

test("the same fingerprint replaces an alert when it switches to owner-only and back", async () => {
  const args = ["--thread", "thread-a", "--project", "studio", "--title", "Publish package",
    "--kind", "attention", "--ask", "Who should publish?", "--fingerprint", "publish"];
  const relayable = [...args, "--recommend", "Publish the package."];
  const ownerOnly = [...args, "--owner-only"];
  const removed: number[] = [];
  const deps = { ...options(), removeKeyboard: async (id: number) => { removed.push(id); } };
  await notify(relayable, deps);
  await notify(ownerOnly, deps);
  await notify(relayable, deps);

  expect(messages.map((m) => m.keyboard)).toEqual([[[approve, decline]], undefined, [[approve, decline]]]);
  expect(removed).toEqual([1]);
  const state = await readState();
  expect(Object.values(state.alerts).map((a) => [a.status, a.ownerOnly === true])).toEqual([
    ["resolved", false], ["resolved", true], ["open", false],
  ]);
  expect(parseUpdate(update("y", messages[0].text, 1), state).verb).toBe("unknown");
  expect(parseUpdate(update("y", messages[2].text, 3), state).verb).toBe("yes");
});

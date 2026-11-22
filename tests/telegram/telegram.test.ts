import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { run as digest } from "../../src/commands/digest";
import { run as notify } from "../../src/commands/notify";
import { createAlert, verifyAlertCode } from "../../src/core/alerts";
import { audit, readAudit } from "../../src/core/audit";
import { loadPolicy } from "../../src/core/policy";
import { readState, withState } from "../../src/core/state";
import { createTelegramClient } from "../../src/telegram/client";
import { NotFromOwner, parseUpdate } from "../../src/telegram/parse";

const token = "123:synthetic-token";
const config = { chat_id: 42, user_id: 42, chat_type: "private" };
const base = new Date("2026-11-22T00:00:00Z");
const policy = loadPolicy();
const quietPolicy = { ...policy, quiet_hours: { start: "22:00", end: "07:00", tz: "UTC" } };
let dir: string;
let priorDir: string | undefined;
let messages: { text: string; replyTo?: number }[];

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "mybuddy-telegram-"));
  priorDir = process.env.MYBUDDY_STATE_DIR;
  process.env.MYBUDDY_STATE_DIR = dir;
  await writeFile(join(dir, "telegram.json"), JSON.stringify(config));
  messages = [];
});

afterEach(async () => {
  if (priorDir === undefined) delete process.env.MYBUDDY_STATE_DIR;
  else process.env.MYBUDDY_STATE_DIR = priorDir;
  await rm(dir, { recursive: true, force: true });
});

async function send(text: string, opts?: { replyTo?: number }) {
  messages.push({ text, ...opts });
  return { messageId: messages.length };
}

const options = (now = base, policyOverride = policy) => ({ now, policy: policyOverride, send });
const alertArgs = (thread = "thread-a", fingerprint = "head-a") => [
  "--thread", thread, "--project", "studio", "--title", "Add export flow",
  "--kind", "merge", "--ask", "Wants to merge PR #12.", "--recommend", "merge.",
  "--fingerprint", fingerprint, "--action", "merge", "--pr",
  "https://github.com/acme/studio/pull/12", "--head", "head-sha",
];
const update = (text: string, original?: string, messageId?: number) => ({
  message: { from: { id: 42 }, text, ...(original === undefined ? {} : {
    reply_to_message: { text: original, message_id: messageId },
  }) },
});
const codeFrom = (text: string) => text.match(/\nref: (\w+)$/)![1];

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
  await audit({ ...entry, did: "Actually approved", outcome: "done" });
  await audit(entry);
  await expect(digest([], async () => { throw new Error("send failed"); })).rejects.toThrow("send failed");
  await Promise.all([digest([], send), digest([], send)]);
  expect(messages).toHaveLength(1);
  expect(messages[0].text).toContain("Would approve");
  expect(messages[0].text).not.toContain("Actually approved");
  await audit({ ...entry, did: "Would answer" });
  await digest([], send);
  expect(messages).toHaveLength(2);
  expect(messages[1].text).toContain("Would answer");
  expect(messages[1].text).not.toContain("Would approve");
  expect((await readAudit()).filter((e) => e.outcome === "would")).toHaveLength(2);
});

test("parser maps commands and approval aliases, preserves relay text, and uses codes only from reply-to", async () => {
  const { alert, code } = await withState((s) => createAlert(s, {
    threadId: "thread-a", project: "studio", kind: "attention", action: { type: "none" }, fingerprint: "x",
  }));
  const s = await readState();
  const original = `#${alert.id} · studio · title\nask\nref: ${code}`;
  for (const word of ["y", "yes", "approve", "merge", "OK"]) {
    expect(parseUpdate(update(word, original), s)).toEqual({ fromUserId: 42, text: word, alertId: alert.id, code, verb: "yes" });
    expect(parseUpdate(update(`#${alert.id} ${word}`), s)).toEqual({ fromUserId: 42, text: word, alertId: alert.id, verb: "yes" });
  }
  for (const word of ["n", "no", "deny"]) expect(parseUpdate(update(`${alert.id} ${word}`), s).verb).toBe("no");
  for (const [word, minutes] of [["snooze 2h", 120], ["snooze 30m", 30]] as const) {
    expect(parseUpdate(update(word, original), s)).toMatchObject({ verb: "snooze", snoozeMinutes: minutes });
  }
  for (const [word, verb] of [["/status", "status"], ["/pause", "pause"], ["/resume", "resume"],
    ["/dryrun on", "dryrun_on"], ["/dryrun off", "dryrun_off"], ["ordinary text", "unknown"]] as const) {
    expect(parseUpdate(update(word), s).verb).toBe(verb);
  }
  expect(parseUpdate(update(`#${alert.id} Ship it\nWith details`), s)).toMatchObject({ verb: "relay", text: "Ship it\nWith details" });
  expect(parseUpdate(update("ordinary text", "unrelated reply"), s).verb).toBe("unknown");
  expect(parseUpdate(update("a000 y"), s).verb).toBe("unknown");
  s.alerts[alert.id].status = "resolved";
  expect(parseUpdate(update("y", original), s)).toEqual({ fromUserId: 42, text: "y", verb: "unknown" });
});

test("parser throws NotFromOwner for a non-message or a different sender", async () => {
  const s = await readState();
  expect(() => parseUpdate({ edited_message: update("/pause").message }, s)).toThrow(NotFromOwner);
  expect(() => parseUpdate({ message: { from: { id: 43 }, text: "/pause" } }, s)).toThrow(NotFromOwner);
  expect(() => parseUpdate(null, s)).toThrow(NotFromOwner);
});

test.each([false, true])("normal CLI output keeps alert codes private when send fails: %s", async (reject) => {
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
    ? { error: "Telegram sendMessage failed" }
    : { alertId: expect.any(String), sent: true, deduped: false, held: false });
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

test("a digest resumes from the last delivered entry when entries exceed one message", async () => {
  for (let i = 0; i < 8; i++) {
    await audit({ saw: "x".repeat(700), did: `Decision ${i}.`, rule: "dry-run", outcome: "would" });
  }
  await digest([], send);
  await digest([], send);
  await digest([], send);
  expect(messages).toHaveLength(2);
  expect(messages.every(({ text }) => text.length <= 4096)).toBe(true);
  for (let i = 0; i < 8; i++) {
    expect(messages.filter(({ text }) => text.includes(`Decision ${i}.`))).toHaveLength(1);
  }
});

test("delivery is retained if the audit append fails", async () => {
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

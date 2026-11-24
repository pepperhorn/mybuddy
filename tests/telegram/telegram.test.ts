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
import { createTelegramApi, createTelegramClient, type SendMessage } from "../../src/telegram/client";
import { NotFromOwner, parseUpdate } from "../../src/telegram/parse";

const token = "123:synthetic-token";
const config = { chat_id: 42, user_id: 42, chat_type: "private" };
const base = new Date("2026-11-22T00:00:00Z");
const policy = loadPolicy();
const quietPolicy = { ...policy, quiet_hours: { start: "22:00", end: "07:00", tz: "UTC" } };
let dir: string;
let priorDir: string | undefined;
let messages: ({ text: string } & Parameters<SendMessage>[1])[];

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

test("a digest counts overflow once and catches up even when the next audit batch is large", async () => {
  const entry = { saw: "x".repeat(700) + "\nsecond line", did: "Would act", rule: "dry-run", outcome: "would" } as const;
  for (let i = 0; i < 30; i++) await audit({ ...entry, did: `Decision ${i}.` });
  await expect(digest([], send)).resolves.toMatchObject({ out: { sent: true, count: 30 } });
  await digest([], send);
  expect(messages).toHaveLength(1);
  const lines = messages[0].text.split("\n");
  const listed = lines.slice(1, -1);
  expect(messages[0].text.length).toBeLessThanOrEqual(4096);
  expect(listed).toHaveLength(20);
  expect(listed.every((line) => line.startsWith("• ") && line.length <= 202)).toBe(true);
  expect(lines.at(-1)).toBe("…and 10 more");

  await audit({ ...entry, did: "New decision" });
  await digest([], send);
  expect(messages).toHaveLength(2);
  expect(messages[1].text).toContain("New decision");
  expect(messages[1].text).not.toContain("Decision ");
  expect(messages[1].text).not.toContain("…and");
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

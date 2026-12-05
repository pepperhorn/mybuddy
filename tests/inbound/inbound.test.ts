import { beforeEach, expect, test } from "bun:test";
import { readFile, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { run } from "../../src/commands/inbound";
import { runGate } from "../../src/commands/gate";
import { run as reconcile } from "../../src/commands/reconcile";
import { createAlert } from "../../src/core/alerts";
import { bumpAuto } from "../../src/core/counter";
import { readAudit } from "../../src/core/audit";
import { readState, withState } from "../../src/core/state";
import type { AlertAction } from "../../src/core/types";
import type { SendMessage } from "../../src/telegram/client";
import { ctx, fakeGh, policyFile, PR_URL, SHA, useTempState } from "../gate/helpers";

useTempState();
beforeEach(async () => {
  await writeFile(join(ctx.dir, "telegram.json"), JSON.stringify({ chat_id: 42, user_id: 42, chat_type: "private" }));
});

const merge = { type: "merge", prUrl: PR_URL, headSha: SHA } as const;
const answer = { type: "answer", requestId: "stored-question" } as const;

function update(text: string, original?: string, owner = 42) {
  return { message: {
    from: { id: owner },
    chat: { id: 42 },
    text,
    ...(original && { reply_to_message: { message_id: 7, from: { is_bot: true }, text: original } }),
  }};
}

const recommendation = "Use the displayed choice";

async function alertFixture(action: AlertAction = { type: "approve" }, legacy = false) {
  return withState((s) => {
    for (let i = 0; i < 3; i++) bumpAuto(s, "thread-1", 3);
    const kind = { approve: "approval", answer: "question", merge: "merge", none: "attention" } as const;
    const { alert, code } = createAlert(s, {
      action, kind: kind[action.type], threadId: "thread-1", project: "studio", fingerprint: "fixture", telegramMessageId: 7,
    });
    Object.assign(alert, { title: "Fixture thread" });
    if (action.type === "answer" && !legacy) alert.recommendation = recommendation;
    return { id: alert.id, code, original: `#${alert.id} · studio · Fixture thread\nref: ${code}` };
  });
}

async function inbound(input: unknown, deps?: Parameters<typeof run>[1]) {
  const file = join(ctx.dir, "update.json");
  await writeFile(file, JSON.stringify(input));
  return run(["--update-file", file], { removeKeyboard: async () => {}, ...deps });
}

test("merge approval calls the gate with open proof in a private temp file and confirms only a verified merge", async () => {
  const { id, code, original } = await alertFixture(merge);
  let path = "";
  const result = await inbound(update("y", original), { gate: async (args) => {
    path = args.at(-1)!;
    expect(args).toEqual(["merge", "--pr", PR_URL, "--project", "studio", "--thread", "thread-1", "--alert", id, "--code-file", path]);
    expect((await stat(path)).mode & 0o777).toBe(0o600);
    expect(await readFile(path, "utf8")).toBe(code);
    expect((await readState()).alerts[id].status).toBe("open");
    return { exit: 0, out: { merged: true, mode: "human", marker: "[mybuddy #gate-marker]", text: "Shaun approved the merge. The pull request is merged." } };
  }});
  expect(result).toMatchObject({ exit: 0, out: { reply: "Pull request merged.", next: { type: "note", threadId: "thread-1", marker: expect.any(String) } } });
  expect((await readState()).threads["thread-1"].autoCount).toBe(0);
  expect(JSON.stringify([result, await readAudit(), await readState()])).not.toContain(code);
  expect(await Bun.file(path).exists()).toBe(false);
});

test.each(["typed", "wrong"])("merge refuses %s proof without calling the gate even when auto is enabled", async (proof) => {
  const { id, code, original } = await alertFixture(merge);
  await withState((s) => { s.dryRunOverride = false; });
  const result = await inbound(proof === "typed" ? update(`#${id} y`) : update("y", original.replace(code, "0".repeat(32))),
    { gate: async () => { throw new Error("must not call gate"); } });
  expect(result.exit).toBe(2);
  expect(result.out.reply).toContain("Reply to the original alert");
  expect((await readState()).threads["thread-1"].autoCount).toBe(3);
  expect((await readState()).alerts[id].status).toBe("open");
});

test.each([false, true])("a superseded merge alert cannot fall back to auto (ph-orch: %s)", async (phOrch) => {
  const { id, original } = await alertFixture(merge);
  const fake = fakeGh({ phOrch });
  const result = await inbound(update("y", original), {
    policyPath: await policyFile(),
    gh: async (args) => {
      if (fake.calls.length === 0) await withState((s) => { s.alerts[id].status = "resolved"; });
      return fake.gh(args);
    },
  });
  expect(fake.merges).toHaveLength(0);
  expect(result).toMatchObject({ exit: 2, out: { next: { type: "none" } } });
  expect(result.out.reply).toContain("no longer open");
});

test.each([false, true])("a proven yes relays a draft ph-orch approval without merging (dry run: %j)", async (dryRun) => {
  const { id, code, original } = await alertFixture(merge);
  const fake = fakeGh({ phOrch: true, view: { isDraft: true } });
  const result = await inbound(update("y", original), { gh: fake.gh, policyPath: await policyFile(`dry_run: ${dryRun}\n`) });
  const [entry] = await readAudit();
  const text = `Shaun approves merging PR #7 at head abc1234 (alert #${id}). Run your own merge gates; this is not a merge.`;
  expect(result).toEqual({ exit: 0, out: { reply: "Merge approval passed to the lead.",
    next: { type: "note", threadId: "thread-1", marker: `[mybuddy #${entry.id}]`, text } } });
  expect(entry).toMatchObject({ origin: "gate", action: "merge", outcome: "done", alertId: id, ownerProven: true, decision: text });
  expect(JSON.stringify([result, entry])).not.toContain(code);
  expect((await readState()).alerts[id].status).toBe("resolved");
  expect(fake.merges).toEqual([]);
});

test.each([
  ["head commit changed", { headRefOid: "0".repeat(40) }, false],
  ["not OPEN", { state: "CLOSED" }, false],
  ["supervisor is paused", {}, true],
] as const)("ph-orch relay still refuses in dry run: %s", async (reason, view, paused) => {
  const { id, original } = await alertFixture(merge);
  if (paused) await withState((s) => { s.paused = true; });
  const fake = fakeGh({ phOrch: true, views: [{ isDraft: true }, { isDraft: true, ...view }] });
  const result = await inbound(update("y", original), { gh: fake.gh, policyPath: await policyFile("dry_run: true\n") });
  expect(result).toMatchObject({ exit: 2, out: { reply: expect.stringContaining(reason), next: { type: "none" } } });
  expect((await readState()).alerts[id].status).toBe("open");
  expect((await readAudit()).every((entry) => !entry.action)).toBe(true);
  expect(fake.merges).toEqual([]);
});

test("a changed head stays open and the gate explains the refusal", async () => {
  const { id, original } = await alertFixture({ ...merge, headSha: "0".repeat(40) });
  const fake = fakeGh();
  const result = await inbound(update("y", original), { gh: fake.gh });
  expect(result.exit).toBe(2);
  expect(result.out.reply).toContain("head commit changed");
  expect(fake.merges).toEqual([]);
  expect((await readState()).alerts[id].status).toBe("open");
});

test.each([
  { merged: true, alarm: "merged into unexpected base" },
  { merged: "unknown", alarm: "merge outcome unconfirmed" },
  { merged: false },
])("does not report merge completion for %j", async (out) => {
  const { original } = await alertFixture(merge);
  const messages: string[] = [];
  const result = await inbound(update("yes", original), {
    gate: async () => ({ exit: 1, out }),
    send: async (text) => { messages.push(text); return { messageId: 8 }; },
  });
  expect(result.exit).toBe(1);
  expect(result.out.reply).not.toBe("Pull request merged.");
  expect(result.out.next).toEqual({ type: "none" });
  expect(messages).toHaveLength(out.alarm ? 1 : 0);
  if (out.alarm) expect(messages[0]).toContain(out.alarm);
});

test("would-merge is not a completion, and a thrown gate cannot leak proof or leave the temp file", async () => {
  const { code, original } = await alertFixture(merge);
  const would = await inbound(update("yes", original), { gate: async () => ({ exit: 0, out: { merged: false, dryRun: true } }) });
  expect(would.out.reply).toContain("dry run");
  let path = "";
  const failed = await inbound(update("yes", original), { gate: async (args) => {
    path = args.at(-1)!;
    throw new Error(code);
  }});
  expect(failed.exit).toBe(1);
  expect(JSON.stringify([failed, await readAudit()])).not.toContain(code);
  expect(await Bun.file(path).exists()).toBe(false);
});

test.each([{ type: "approve" } as const, answer])("yes on a %s alert calls the human gate before resolving", async (action) => {
  const { id, original } = await alertFixture(action);
  const result = await inbound(update("y", original), {
    gate: async (args, deps) => {
      expect(args[0]).toBe(action.type);
      expect(args).toContain("--human");
      expect((await readState()).alerts[id].status).toBe("open");
      return runGate(args, deps);
    },
  });
  expect(result).toMatchObject({ exit: 0, out: { next: {
    type: action.type === "approve" ? "go_ahead" : "answer", threadId: "thread-1", marker: expect.stringMatching(/^\[mybuddy #[0-9a-f-]+\]$/),
    ...(action.type === "answer" ? { requestId: "stored-question", text: recommendation } : {}),
  } } });
  const state = await readState();
  expect(state.alerts[id].status).toBe("resolved");
  expect(state.threads["thread-1"].autoCount).toBe(0);
});

test("answers the request returned by the gate", async () => {
  const { original } = await alertFixture(answer);
  const result = await inbound(update("yes", original), { gate: async () =>
    ({ exit: 0, out: { allowed: true, marker: "[mybuddy #gate-marker]", requestId: "gate-request" } }) });
  expect(result.out.next).toEqual({ type: "answer", threadId: "thread-1", marker: "[mybuddy #gate-marker]", requestId: "gate-request", text: recommendation });
});

test("yes on an attention alert without a recommendation asks for relay text", async () => {
  const { id, original } = await alertFixture({ type: "none" });
  const result = await inbound(update("approve", original));
  expect(result.out.next).toEqual({ type: "none" });
  expect(result.out.reply).toBe("Please reply with the text you want to send to the thread.");
  expect((await readState()).threads["thread-1"].autoCount).toBe(0);
  expect((await readState()).alerts[id].status).toBe("open");
});

test("verified yes relays an attention recommendation with a reconcilable marker and resolves the alert", async () => {
  const { id, code, original } = await alertFixture({ type: "none" });
  await withState((s) => { s.alerts[id].recommendation = recommendation; });
  const now = new Date("2026-11-24T05:04:00Z");
  const decision = await inbound(update("y", original), { now });
  const [entry] = await readAudit();
  const text = `Shaun decided via Telegram (alert #${id}, "Fixture thread"): ${recommendation}`;
  expect(decision).toEqual({ exit: 0, out: {
    reply: `Sending the recommendation for #${id} to the thread.`,
    next: { type: "relay", threadId: "thread-1", marker: `[mybuddy #${entry.id}]`, text },
  } });
  expect(entry).toMatchObject({ origin: "inbound", rule: "inbound.relay", action: "relay", outcome: "done",
    decision: text, alertId: id, ownerProven: true });
  expect(JSON.stringify([decision, entry])).not.toContain(code);
  const state = await readState();
  expect(state.alerts[id].status).toBe("resolved");
  expect(state.threads["thread-1"]).toMatchObject({ autoCount: 0, lastHumanAt: now.toISOString() });
  expect((await reconcile(["--thread", "thread-1", "--markers", entry.id, "--position", "1"],
    async () => ({ messageId: 1 }))).exit).toBe(0);
  expect((await inbound(update("y", original))).out.next).toEqual({ type: "none" });
});

test("yes refuses attention recommendations without original alert proof", async () => {
  const { id, code, original } = await alertFixture({ type: "none" });
  await withState((s) => { s.alerts[id].recommendation = recommendation; });
  for (const input of [update(`#${id} y`), update("y", original.replace(code, "0".repeat(32)))]) {
    expect(await inbound(input)).toEqual({ exit: 2, out: {
      reply: "Reply to the original alert message to approve it.", next: { type: "none" },
    } });
  }
  const state = await readState();
  expect(state.alerts[id].status).toBe("open");
  expect(state.threads["thread-1"].autoCount).toBe(3);
  expect((await readAudit()).map((entry) => entry.action)).toEqual([undefined, undefined]);
});

test("thumbs-up requires proof and then approves through the human gate", async () => {
  const { id, code, original } = await alertFixture();
  for (const input of [update(`#${id} 👍`), update("👍", original.replace(code, "0".repeat(32)))]) {
    expect(await inbound(input, { gate: async () => { throw new Error("must not call gate"); } }))
      .toEqual({ exit: 2, out: { reply: "Reply to the original alert message to approve it.", next: { type: "none" } } });
  }
  const state = await readState();
  expect(state.alerts[id].status).toBe("open");
  expect(state.threads["thread-1"].autoCount).toBe(3);
  expect(await inbound(update("👍", original))).toMatchObject({
    exit: 0, out: { next: { type: "go_ahead", threadId: "thread-1", marker: expect.any(String) } },
  });
  expect((await readState()).alerts[id].status).toBe("resolved");
});

test("go-ahead names the approved work and records the redacted text on the gate marker", async () => {
  const { id, code, original } = await alertFixture();
  await withState((s) => Object.assign(s.alerts[id], {
    title: `Export\nflow ${code}`, ask: `Add CSV\nexport ${code}?`, recommendation: "Build CSV\n export.",
  }));
  const result = await inbound(update("y", original));
  const [entry] = await readAudit();
  const text = `Shaun approved via Telegram (alert #${id}, "Export flow [redacted]"): Add CSV export [redacted]? → Build CSV export.`;
  expect(result.out.next).toEqual({ type: "go_ahead", threadId: "thread-1", marker: `[mybuddy #${entry.id}]`, text });
  expect(entry).toMatchObject({ origin: "gate", action: "approve", outcome: "done", alertId: id, ownerProven: true, decision: text });
  expect(JSON.stringify([result, entry])).not.toContain(code);
});

test("proven thumbs-up sends the saved thread attention recommendation", async () => {
  const { id, original } = await alertFixture({ type: "none" });
  await withState((s) => { s.alerts[id].recommendation = recommendation; });
  const decision = await inbound(update("👍", original));
  const [entry] = await readAudit();
  expect(decision).toEqual({ exit: 0, out: {
    reply: `Sending the recommendation for #${id} to the thread.`,
    next: { type: "relay", threadId: "thread-1", marker: `[mybuddy #${entry.id}]`,
      text: `Shaun decided via Telegram (alert #${id}, "Fixture thread"): ${recommendation}` },
  } });
  expect((await readState()).alerts[id].status).toBe("resolved");
});

test("blank recommendations and recommendations containing any alert code need relay text", async () => {
  const { id, code, original } = await alertFixture({ type: "none" });
  const other = await alertFixture();
  for (const text of ["  ", `Use ${code}`, `Use ${other.code.toUpperCase()}`]) {
    await withState((s) => { s.alerts[id].recommendation = text; });
    expect(await inbound(update("y", original))).toEqual({ exit: 0, out: {
      reply: "Please reply with the text you want to send to the thread.", next: { type: "none" },
    } });
    expect((await readState()).alerts[id].status).toBe("open");
  }
  expect((await readAudit()).map((entry) => entry.action)).toEqual([undefined, undefined, undefined]);
});

test("no dismisses an attention alert without posting to the thread", async () => {
  const { id, original } = await alertFixture({ type: "none" });
  expect(await inbound(update("n", original))).toEqual({ exit: 0, out: {
    reply: `Dismissed #${id}.`, next: { type: "none" },
  } });
  expect((await readState()).alerts[id].status).toBe("resolved");
  const [entry] = await readAudit();
  expect(entry.rule).toBe("inbound.no");
  expect(entry).not.toHaveProperty("action");
});

test("yes and no on status notices keep their status behavior", async () => {
  const { id, original } = await alertFixture({ type: "none" });
  await withState((s) => {
    s.alerts[id].threadId = "mybuddy:status";
    s.alerts[id].recommendation = recommendation;
  });
  expect((await inbound(update("y", original))).out).toEqual({
    reply: `Alert #${id} has no action to approve.`, next: { type: "none" },
  });
  expect((await readState()).alerts[id].status).toBe("open");
  expect((await inbound(update("n", original))).out).toEqual({
    reply: "Mybuddy: active. Dry run: on.", next: { type: "none" },
  });
  expect((await readState()).alerts[id].status).toBe("resolved");
});

test.each([true, false])("denial resolves, has a reconcilable marker, and only verified proof resets the cap (%s)", async (verified) => {
  const { id, original } = await alertFixture();
  const result = await inbound(verified ? update("n", original) : update(`#${id} deny`));
  expect(result.out.next).toMatchObject({ type: "deny", threadId: "thread-1", marker: expect.any(String) });
  const state = await readState();
  expect(state.alerts[id].status).toBe("resolved");
  expect(state.threads["thread-1"].autoCount).toBe(verified ? 0 : 3);
  const entry = (await readAudit()).at(-1)!;
  const text = `Shaun declined via Telegram (alert #${id}, "Fixture thread").`;
  expect(result.out.next).toMatchObject({ marker: `[mybuddy #${entry.id}]`, text });
  expect(entry).toMatchObject({ origin: "inbound", action: "deny", decision: text, alertId: id, ownerProven: verified });
  expect((await reconcile(["--thread", "thread-1", "--markers", entry.id, "--position", "1"], async () => ({ messageId: 1 }))).exit).toBe(0);
});

test("snooze sets its deadline and does not reset the cap", async () => {
  const { id, original } = await alertFixture();
  const result = await inbound(update("snooze 2h", original), { now: new Date("2026-11-22T13:00:00Z") });
  expect(result.out.next).toEqual({ type: "none" });
  const state = await readState();
  expect(state.alerts[id]).toMatchObject({ status: "snoozed", snoozeUntil: "2026-11-22T15:00:00.000Z" });
  expect(state.threads["thread-1"].autoCount).toBe(3);
});

test.each([true, false])("relays free text with a marker, but only a verified reply resets the cap (%s)", async (verified) => {
  const { id, original } = await alertFixture();
  const reply = "add /tmp/foo to the allowlist";
  const result = await inbound(verified ? update(reply, original) : update(`#${id} ${reply}`));
  const [entry] = await readAudit();
  const text = `Shaun replied via Telegram (alert #${id}, "Fixture thread"): ${reply}`;
  expect(result.out.next).toEqual({ type: "relay", threadId: "thread-1", marker: `[mybuddy #${entry.id}]`, text });
  expect(entry).toMatchObject({ decision: text, alertId: id, ownerProven: verified });
  expect((await readState()).threads["thread-1"].autoCount).toBe(verified ? 0 : 3);
});

test("does not copy an alert code that the owner echoed in a relay", async () => {
  const { id, code } = await alertFixture();
  const result = await inbound(update(`#${id} Can you check ${code}?`));
  expect(result.out.next).toMatchObject({ type: "relay", text: `Shaun replied via Telegram (alert #${id}, "Fixture thread"): Can you check [redacted]?` });
  expect(JSON.stringify([result, await readAudit()])).not.toContain(code);
});

test("ambiguous text lists open alert ids and titles, and /status returns a status action", async () => {
  const { id } = await alertFixture();
  const unknown = await inbound(update("hello"));
  expect(unknown.out.reply).toContain(`#${id} · Fixture thread`);
  expect(unknown.out.next).toEqual({ type: "none" });
  const status = await inbound(update("/status"));
  expect(status.out.next).toEqual({ type: "status" });
  expect(status.out.reply).toContain("Dry run: on");
});

test("a plain y explains how to reply and lists open alerts without their proof codes", async () => {
  const { id, code } = await alertFixture();
  await withState((s) => { Object.assign(s.alerts[id], { title: `Fixture thread ${code}` }); });
  expect(await inbound(update("y"))).toEqual({ exit: 0, out: {
    reply: `Reply to the alert message itself. Swipe or long-press the alert, then choose Reply and send y, n, or text.\n#${id} · Fixture thread [redacted]`,
    next: { type: "none" },
  } });
  expect(await readAudit()).toEqual([{
    id: expect.any(String), at: expect.any(String), origin: "inbound", saw: "Telegram unknown",
    did: "asked which alert", rule: "inbound.unknown", outcome: "refused",
  }]);
});

test("a plain y with no open alerts returns only the empty state", async () => {
  expect(await inbound(update("y"))).toEqual({ exit: 0, out: { reply: "No open alerts.", next: { type: "none" } } });
});

test("pause and dryrun on need no proof; nonowners have no action or reply", async () => {
  expect((await inbound(update("/pause", undefined, 99))).out).toEqual({ reply: "", next: { type: "none" } });
  expect((await readState()).paused).toBe(false);
  expect((await inbound(update("/pause"))).exit).toBe(0);
  expect((await inbound(update("/dryrun on"))).exit).toBe(0);
  expect(await readState()).toMatchObject({ paused: true, dryRunOverride: true });
});

test.each([["/resume", "paused"], ["/dryrun off", "dryRunOverride"]] as const)("%s needs valid reply-to proof and sends a status alert to confirm", async (command, flag) => {
  await withState((s) => { s.paused = true; s.dryRunOverride = true; });
  const { code, original } = await alertFixture();
  const messages: string[] = [];
  const send = async (text: string) => { messages.push(text); return { messageId: 7 }; };
  for (const input of [update(command), update(command, original.replace(code, "0".repeat(32)))]) {
    expect((await inbound(input, { send })).out.reply)
      .toBe("Reply to my status message with /resume (or /dryrun off) to confirm.");
    expect((await readState())[flag]).toBe(true);
  }
  expect(messages).toHaveLength(1);
  const notice = Object.values((await readState()).alerts).find((a) => a.kind === "attention")!;
  expect(notice).toMatchObject({ status: "open", telegramMessageId: 7 });
  const proven = await inbound(update(command, messages[0]), { send });
  expect(proven.exit).toBe(0);
  expect((await readState())[flag]).toBe(false);
  expect((await readState()).alerts[notice.id].status).toBe("resolved");
  expect((await readState()).threads["thread-1"].autoCount).toBe(3);
});

test("invalid update files fail with a fixed message and no raw body", async () => {
  const path = join(ctx.dir, "bad.json");
  await writeFile(path, "invalid-body-content");
  await expect(run(["--update-file", path])).rejects.toThrow("Could not read a JSON Telegram update");
});

test("the real merge gate resolves a verified alert only after fake GitHub confirms the pinned merge", async () => {
  const { id, original } = await alertFixture(merge);
  const fake = fakeGh();
  const result = await inbound(update("y", original), { gh: fake.gh });
  expect(result).toMatchObject({ exit: 0, out: { reply: "Pull request merged.", next: { type: "note", threadId: "thread-1", marker: expect.any(String) } } });
  expect(fake.merges).toHaveLength(1);
  expect(fake.merges[0].slice(-2)).toEqual(["--match-head-commit", SHA]);
  expect((await readState()).alerts[id].status).toBe("resolved");
  expect((await inbound(update("y", original), { gh: fake.gh })).out.reply).toBe("No open alerts.");
  expect(fake.merges).toHaveLength(1);
});

test("CLI dispatch returns one JSON result and keeps quoted proof out of stdout, stderr and audit", async () => {
  const { code, original } = await alertFixture(answer);
  const path = join(ctx.dir, "answer.json");
  await writeFile(path, JSON.stringify(update("y", original)), { mode: 0o600 });
  const child = Bun.spawn([process.execPath, "--no-env-file", join(import.meta.dir, "../../bin/buddy"), "inbound", "--update-file", path], {
    cwd: ctx.dir, env: { MYBUDDY_STATE_DIR: ctx.dir }, stdout: "pipe", stderr: "pipe",
  });
  const [exit, stdout, stderr] = await Promise.all([child.exited, new Response(child.stdout).text(), new Response(child.stderr).text()]);
  expect(exit).toBe(0);
  expect(JSON.parse(stdout)).toMatchObject({ next: { type: "answer", requestId: "stored-question" } });
  expect(stderr).toBe("");
  expect(stdout + stderr + JSON.stringify(await readAudit())).not.toContain(code);
});

test("a question approval uses exactly the recommendation displayed by notify", async () => {
  const { run: notify } = await import("../../src/commands/notify");
  let displayed = "";
  await notify(["--thread", "thread-1", "--project", "studio", "--title", "Question", "--kind", "question",
    "--ask", "Choose one", "--recommend", "Option B\n with exact wording", "--fingerprint", "question",
    "--action", "answer", "--request", answer.requestId], { send: async (message) => {
    displayed = message;
    return { messageId: 7 };
  }});
  const result = await inbound(update("y", displayed));
  const entry = (await readAudit()).at(-1)!;
  const text = "Option B\n with exact wording";
  expect(result.out.next).toMatchObject({ type: "answer", requestId: answer.requestId, marker: `[mybuddy #${entry.id}]`, text });
  expect(entry).toMatchObject({ origin: "gate", action: "answer", outcome: "done", ownerProven: true,
    alertId: Object.keys((await readState()).alerts)[0], decision: text });
  expect(displayed).toContain("Recommend: Option B\n with exact wording");
});

test("a legacy question remains open and asks for words that can then be relayed", async () => {
  const { id, original } = await alertFixture(answer, true);
  const decision = await inbound(update("y", original));
  expect(decision.out.next).toEqual({ type: "none" });
  expect(decision.out.reply).toContain("reply with the answer in words");
  expect((await readState()).alerts[id].status).toBe("open");
  expect((await inbound(update("Option C", original))).out.next).toMatchObject({
    type: "relay", text: `Shaun replied via Telegram (alert #${id}, "Fixture thread"): Option C`,
  });
});

test("a confirmed owner merge emits a marked thread note", async () => {
  const { id, original } = await alertFixture(merge);
  const result = await inbound(update("y", original), { gh: fakeGh().gh });
  const finished = (await readAudit()).at(-1)!;
  const text = "Shaun approved the merge. The pull request is merged.";
  expect(result.out.next).toMatchObject({
    type: "note", threadId: "thread-1", marker: `[mybuddy #${finished.id}]`, text,
  });
  expect(finished).toMatchObject({ origin: "gate", action: "merge", outcome: "done", ownerProven: true, alertId: id, decision: text });
  expect(finished).toMatchObject({ origin: "gate", action: "merge", outcome: "done", threadId: "thread-1" });
  expect((await reconcile(["--thread", "thread-1", "--markers", finished.id, "--position", "1"],
    async () => ({ messageId: 1 }))).exit).toBe(0);
});

test("a merge alarm sends once and informs the inbound prompt it was delivered", async () => {
  const { original } = await alertFixture(merge);
  const messages: string[] = [];
  const result = await inbound(update("y", original), {
    gate: async () => ({ exit: 1, out: { merged: true, alarm: "merged into unexpected base" } }),
    send: async (message) => { messages.push(message); return { messageId: 9 }; },
  });
  expect(messages).toHaveLength(1);
  expect(result).toMatchObject({ exit: 1, out: { urgentAlert: "sent", next: { type: "none" } } });
  const prompt = await Bun.file(join(import.meta.dir, "../../prompts/inbound.md")).text();
  expect(prompt).toMatch(/urgentAlert: "sent"`, stop without sending any message/);
});

test("an ambiguous merge alarm delivery tells the prompt to stop without sending again", async () => {
  const { original } = await alertFixture(merge);
  let attempts = 0;
  const result = await inbound(update("y", original), {
    gate: async () => ({ exit: 1, out: { merged: "unknown", alarm: "merge outcome unconfirmed" } }),
    send: async () => { attempts++; throw new Error("ambiguous delivery"); },
  });
  expect(attempts).toBe(1);
  expect(result).toMatchObject({ exit: 1, out: { urgentAlert: "unconfirmed", next: { type: "none" } } });
});

test("a 241-character recommendation is displayed, saved and returned intact on yes", async () => {
  const { run: notify } = await import("../../src/commands/notify");
  const text = "A".repeat(240) + "B";
  let displayed = "";
  const result = await notify(["--thread", "thread-1", "--project", "studio", "--title", "Question", "--kind", "question",
    "--ask", "Choose one", "--recommend", text, "--fingerprint", "long-question",
    "--action", "answer", "--request", answer.requestId], { send: async (message) => {
    displayed = message;
    return { messageId: 7 };
  }});
  expect(result.exit).toBe(0);
  expect(displayed).toContain(`Recommend: ${text}\n`);
  expect(Object.values((await readState()).alerts)[0].recommendation).toBe(text);
  expect((await inbound(update("y", displayed))).out.next).toMatchObject({ type: "answer", text });
});

test("a 1501-character question recommendation is refused before storing or sending", async () => {
  const { run: notify } = await import("../../src/commands/notify");
  const common = ["--thread", "thread-1", "--project", "studio", "--title", "Question", "--kind", "question",
    "--ask", "Choose one", "--fingerprint", "oversized-question", "--action", "answer", "--request", answer.requestId];
  const messages: string[] = [];
  const send = async (message: string) => { messages.push(message); return { messageId: 7 }; };
  const state = await readState();
  expect(await notify([...common, "--recommend", "A".repeat(1501)], { send }))
    .toMatchObject({ exit: 2, out: { code: "recommendation_too_long", reason: expect.stringContaining("1500") } });
  expect(messages).toEqual([]);
  expect(await readState()).toEqual(state);
  expect(await readAudit()).toEqual([]);

  expect((await notify(common, { send })).exit).toBe(0);
  expect(messages[0]).toContain("Reply with the answer in words");
  expect(messages[0]).not.toContain("Recommend:");
  expect((await inbound(update("y", messages[0]))).out.next).toEqual({ type: "none" });
  expect((await inbound(update("Option D", messages[0]))).out.next).toMatchObject({
    type: "relay", text: expect.stringMatching(/^Shaun replied via Telegram \(alert #a[\da-z]{3}, "Question"\): Option D$/),
  });
});

test("a full multiline 1500-character recommendation remains actionable after quiet hours", async () => {
  const { run: notify } = await import("../../src/commands/notify");
  const { loadPolicy } = await import("../../src/core/policy");
  const policy = { ...loadPolicy(), quiet_hours: { start: "22:00", end: "07:00", tz: "UTC" } };
  const prefix = "  Option B\n\nKeep these paragraphs.\n";
  const text = prefix.padEnd(1500, "X");
  const messages: string[] = [];
  const send = async (message: string) => { messages.push(message); return { messageId: 5 + messages.length }; };
  const quiet = { policy, send, now: new Date("2026-11-22T01:00:00Z") };
  await notify(["--thread", "another-thread", "--project", "studio", "--title", "Attention", "--kind", "attention",
    "--ask", "Question", "--recommend", "Review it", "--fingerprint", "attention"], quiet);
  await notify(["--thread", "thread-1", "--project", "studio", "--title", "Question", "--kind", "question",
    "--ask", "Choose one", "--recommend", text, "--fingerprint", "multiline-question",
    "--action", "answer", "--request", answer.requestId], quiet);
  expect(messages).toEqual([]);

  const after = { ...quiet, now: new Date("2026-11-22T07:01:00Z") };
  await notify(["--flush"], after);
  await notify(["--flush"], after);
  expect(messages).toHaveLength(2);
  expect(messages[1]).toContain(`Recommend: ${text}\n`);
  expect((await inbound(update("y", messages[1]))).out.next).toMatchObject({ type: "answer", text });
});

function callback(original: string, data = "y") {
  return { callback_query: {
    id: "fixture-query",
    from: { id: 42 },
    message: { message_id: 7, chat: { id: 42 }, from: { is_bot: true }, text: original, date: 1 },
    data,
  }};
}

test.each([
  { type: "approve" } as const, answer, merge, { type: "none" } as const,
].map((action) => [action.type, action] as const))("button decisions match proven replies on a %s alert", async (_, action) => {
  const { id, original, code } = await alertFixture(action);
  await withState((s) => {
    Object.assign(s.alerts[id], { telegramKeyboard: true, recommendation });
  });
  const baseline = await readState();
  for (const verb of ["y", "n"]) {
    const removed: number[] = [];
    const events: unknown[] = [];
    const send: SendMessage = async (...args) => { events.push(args); return { messageId: 9 }; };
    const deps = {
      answerCallback: async (...args: string[]) => { events.push(args); },
      send,
      removeKeyboard: async (messageId: number) => {
        expect((await readState()).alerts[id].status).toBe("resolved");
        removed.push(messageId);
        events.push("remove keyboard");
      },
    };
    const decideVia = async (input: unknown) => {
      const fake = fakeGh();
      await withState((s) => { Object.assign(s, structuredClone(baseline)); });
      const result = await inbound(input, { ...deps, gh: (args) => { events.push("GitHub read or merge"); return fake.gh(args); } });
      expect(fake.merges.map((args) => args.slice(-2))).toEqual(
        verb === "y" && action.type === "merge" ? [["--match-head-commit", SHA]] : [],
      );
      const entry = (await readAudit()).at(-1)!;
      if ("marker" in result.out.next) {
        expect(result.out.next.marker).toBe(`[mybuddy #${entry.id}]`);
        result.out.next.marker = "[mybuddy #fixture]";
      }
      const { origin, rule, outcome, action: loggedAction, saw } = entry;
      const state = await readState();
      expect(result.exit).toBe(0);
      expect(state.alerts[id].status).toBe("resolved");
      expect(state.threads["thread-1"].autoCount).toBe(0);
      expect(JSON.stringify([result, entry, events, state])).not.toContain(code);
      return { result, audit: { origin, rule, outcome, loggedAction, saw } };
    };
    const replyDecision = await decideVia(update(verb, original));
    expect(events.every((event) => typeof event === "string")).toBe(true);
    events.length = 0;
    expect(await decideVia(callback(original, verb))).toEqual(replyDecision);
    expect(events.slice(0, 2)).toEqual([["fixture-query", "Received"], [`👍 Got it. Working on #${id}…`, { replyTo: 7 }]]);
    expect(events.slice(2).every((event) => typeof event === "string")).toBe(true);
    expect(removed).toEqual([7, 7]);
  }
});

test.each([
  ["question", answer, "Please reply with the answer in words. I will relay it to the thread."],
  ["attention", { type: "none" } as const, "Please reply with the text you want to send to the thread."],
] as const)("a %s tap without a saved recommendation asks for words and leaves the alert open", async (_, action, reply) => {
  const { id, original, code } = await alertFixture(action, true);
  await withState((s) => { Object.assign(s.alerts[id], { telegramKeyboard: true }); });
  const events: unknown[] = [];
  const result = await inbound(callback(original), {
    answerCallback: async (...args) => { events.push(args); },
    send: async (...args) => { events.push(args); return { messageId: 9 }; },
    gate: async () => { events.push("gate"); throw new Error("unexpected gate call"); },
    removeKeyboard: async () => { events.push("remove keyboard"); },
  });
  expect(result).toEqual({ exit: 0, out: { reply, next: { type: "none" } } });
  expect(events).toEqual([["fixture-query", "Received"], [`👍 Got it. #${id} needs your answer in words.`, { replyTo: 7 }]]);
  expect(JSON.stringify(events)).not.toContain(code);
  expect((await readState()).alerts[id]).toMatchObject({ status: "open", telegramKeyboard: true });
});

test("invalid or stale taps do not act, and only owner messages get receipts", async () => {
  const { id, code, original } = await alertFixture();
  const { callback_query: good } = callback(original);
  const otherId = id === "aaaa" ? "aaab" : "aaaa";
  const inputs = [
    { ...good, from: { id: 99 } },
    { ...good, message: { ...good.message, chat: { id: 99 } } },
    { ...good, data: "approve" },
    { ...good, message: undefined },
    { ...good, message: { ...good.message, date: 0 } },
    { ...good, message: { ...good.message, text: "Supervisor status" } },
    { ...good, message: { ...good.message, message_id: 8 } },
    { ...good, message: { ...good.message, message_id: 8, text: original.replace(id, otherId) } },
    { ...good, message: { ...good.message, text: original.replace(id, otherId) } },
    { ...good, message: { ...good.message, text: original.replace(code, "0".repeat(32)) } },
    { ...good, data: "n", message: { ...good.message, text: original.split("\n")[0] } },
  ];
  const responses: string[] = [];
  const receipts: unknown[] = [];
  const deps = {
    gate: async () => { receipts.push("gate"); throw new Error("unexpected gate call"); },
    answerCallback: async (_: string, text: string) => { responses.push(text); },
    send: async (text: string, opts?: { replyTo?: number }) => { receipts.push([text, opts]); return { messageId: 9 }; },
    removeKeyboard: async () => { throw new Error("unexpected keyboard removal"); },
  };
  const ignored = { exit: 0, out: { reply: "", next: { type: "none" } } } as const;
  const open = await readState();
  const handled = [`👍 Got it. #${id} was already handled.`, { replyTo: 7 }];
  const unknown = ["👍 Got it. This alert was already handled.", { replyTo: 8 }];
  const refused = [`👍 Got it, but this button is no longer valid for #${id}. Reply to the alert message with y or n.`, { replyTo: 7 }];
  const expected = [[], [], [refused], [], [refused], [handled], [unknown], [unknown], [refused], [refused], [refused]];
  for (const [index, query] of inputs.entries()) {
    expect(await inbound({ callback_query: query }, deps)).toEqual(ignored);
    expect(await readState()).toEqual(open);
    expect(receipts.splice(0)).toEqual(expected[index]);
  }
  expect(responses).toEqual([
    "Ignored", "Ignored", "Ignored", "Already handled", "Ignored", "Already handled",
    "Already handled", "Already handled", "Already handled", "Ignored", "Ignored",
  ]);
  for (const setState of [
    () => withState((s) => { s.heldAlerts.push(id); }),
    () => withState((s) => { s.heldAlerts = []; s.alerts[id].status = "snoozed"; }),
    () => withState((s) => { s.alerts[id].status = "resolved"; }),
    () => withState((s) => { s.alerts[id].status = "open"; s.alerts[id].threadId = "mybuddy:status"; }),
  ]) {
    await setState();
    expect(await inbound(callback(original), deps)).toEqual(ignored);
    expect(responses.at(-1)).toBe("Already handled");
  }
  expect(receipts).toEqual(Array(4).fill(handled));
  expect(JSON.stringify([responses, receipts, await readAudit()])).not.toContain(code);
});

test("callback acknowledgement, receipt and keyboard failures leave the action successful without retry", async () => {
  const { id, original, code } = await alertFixture();
  await withState((s) => { Object.assign(s.alerts[id], { telegramKeyboard: true }); });
  let edits = 0;
  let sends = 0;
  const first = await inbound(callback(original), {
    answerCallback: async () => { throw new Error(code); },
    send: async () => { sends++; throw new Error(code); },
    removeKeyboard: async () => { edits++; throw new Error(code); },
  });
  expect(first).toMatchObject({ exit: 0, out: { next: { type: "go_ahead" }, callbackAnswer: "failed", receipt: "failed" } });
  expect(first.out.reply).toBe("Approval accepted.");
  expect(sends).toBe(1);
  const second = await inbound(callback(original), {
    answerCallback: async (query, text) => {
      expect(query).toBe("fixture-query");
      expect(text).toBe("Already handled");
    },
    send: async () => ({ messageId: 9 }),
    removeKeyboard: async () => { edits++; },
  });
  expect(second).toEqual({ exit: 0, out: { reply: "", next: { type: "none" } } });
  expect(edits).toBe(1);
  expect(JSON.stringify([first, second, await readAudit()])).not.toContain(code);
});

test("a callback cannot merge if the alert resolves during GitHub reads or its stored head has changed", async () => {
  for (const superseded of [true, false]) {
    const { id, original } = await alertFixture(superseded ? merge : { ...merge, headSha: "0".repeat(40) });
    const fake = fakeGh();
    const decision = await inbound(callback(original), {
      policyPath: await policyFile(),
      answerCallback: async () => {},
      send: async () => ({ messageId: 9 }),
      gh: async (args) => {
        if (superseded && fake.calls.length === 0) await withState((s) => { s.alerts[id].status = "resolved"; });
        return fake.gh(args);
      },
    });
    expect(decision).toMatchObject({ exit: 2, out: { next: { type: "none" } } });
    expect(decision.out.reply).toContain(superseded ? "no longer open" : "head commit changed");
    expect(fake.merges).toEqual([]);
    await withState((s) => { s.alerts = {}; });
  }
});

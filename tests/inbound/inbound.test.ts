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

async function alertFixture(action: AlertAction = { type: "approve" }) {
  return withState((s) => {
    for (let i = 0; i < 3; i++) bumpAuto(s, "thread-1", 3);
    const kind = { approve: "approval", answer: "question", merge: "merge", none: "attention" } as const;
    const { alert, code } = createAlert(s, {
      action, kind: kind[action.type], threadId: "thread-1", project: "studio", fingerprint: "fixture", telegramMessageId: 7,
    });
    Object.assign(alert, { title: "Fixture thread" });
    return { id: alert.id, code, original: `#${alert.id} · studio · Fixture thread\nref: ${code}` };
  });
}

async function inbound(input: unknown, deps?: Parameters<typeof run>[1]) {
  const file = join(ctx.dir, "update.json");
  await writeFile(file, JSON.stringify(input));
  return run(["--update-file", file], deps);
}

test("merge approval calls the gate with open proof in a private temp file and confirms only a verified merge", async () => {
  const { id, code, original } = await alertFixture(merge);
  let path = "";
  const result = await inbound(update("y", original), { gate: async (args) => {
    path = args.at(-1)!;
    expect(args).toEqual(["merge", "--pr", PR_URL, "--project", "studio", "--alert", id, "--code-file", path]);
    expect((await stat(path)).mode & 0o777).toBe(0o600);
    expect(await readFile(path, "utf8")).toBe(code);
    expect((await readState()).alerts[id].status).toBe("open");
    return { exit: 0, out: { merged: true, mode: "human" } };
  }});
  expect(result).toEqual({ exit: 0, out: { reply: "Pull request merged.", next: { type: "none" } } });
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

test("a superseded merge alert cannot fall back to auto while the gate reads GitHub facts", async () => {
  const { id, original } = await alertFixture(merge);
  const fake = fakeGh();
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
    gate: async (args) => {
      expect(args[0]).toBe(action.type);
      expect(args).toContain("--human");
      expect((await readState()).alerts[id].status).toBe("open");
      return runGate(args);
    },
  });
  expect(result).toMatchObject({ exit: 0, out: { next: {
    type: action.type === "approve" ? "go_ahead" : "answer", threadId: "thread-1", marker: expect.stringMatching(/^\[mybuddy #[0-9a-f-]+\]$/),
    ...(action.type === "answer" ? { requestId: "stored-question" } : {}),
  } } });
  const state = await readState();
  expect(state.alerts[id].status).toBe("resolved");
  expect(state.threads["thread-1"].autoCount).toBe(0);
});

test("answers the request returned by the gate", async () => {
  const { original } = await alertFixture(answer);
  const result = await inbound(update("yes", original), { gate: async () =>
    ({ exit: 0, out: { allowed: true, marker: "[mybuddy #gate-marker]", requestId: "gate-request" } }) });
  expect(result.out.next).toEqual({ type: "answer", threadId: "thread-1", marker: "[mybuddy #gate-marker]", requestId: "gate-request" });
});

test("yes on an attention alert has no proposed action", async () => {
  const { original } = await alertFixture({ type: "none" });
  const result = await inbound(update("approve", original));
  expect(result.out.next).toEqual({ type: "none" });
  expect(result.out.reply).toContain("no action to approve");
  expect((await readState()).threads["thread-1"].autoCount).toBe(0);
});

test.each([true, false])("denial resolves, has a reconcilable marker, and only verified proof resets the cap (%s)", async (verified) => {
  const { id, original } = await alertFixture();
  const result = await inbound(verified ? update("n", original) : update(`#${id} deny`));
  expect(result.out.next).toMatchObject({ type: "deny", threadId: "thread-1", marker: expect.any(String) });
  const state = await readState();
  expect(state.alerts[id].status).toBe("resolved");
  expect(state.threads["thread-1"].autoCount).toBe(verified ? 0 : 3);
  const entry = (await readAudit()).at(-1)!;
  expect(result.out.next).toMatchObject({ marker: `[mybuddy #${entry.id}]` });
  expect((await reconcile(["--thread", "thread-1", "--markers", entry.id])).exit).toBe(0);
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
  const text = "add /tmp/foo to the allowlist";
  const result = await inbound(verified ? update(text, original) : update(`#${id} ${text}`));
  expect(result.out.next).toMatchObject({ type: "relay", threadId: "thread-1", marker: expect.any(String), text });
  expect((await readState()).threads["thread-1"].autoCount).toBe(verified ? 0 : 3);
});

test("does not copy an alert code that the owner echoed in a relay", async () => {
  const { id, code } = await alertFixture();
  const result = await inbound(update(`#${id} Can you check ${code}?`));
  expect(result.out.next).toMatchObject({ type: "relay", text: "Can you check [redacted]?" });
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
  expect(result).toEqual({ exit: 0, out: { reply: "Pull request merged.", next: { type: "none" } } });
  expect(fake.merges).toHaveLength(1);
  expect(fake.merges[0].slice(-2)).toEqual(["--match-head-commit", SHA]);
  expect((await readState()).alerts[id].status).toBe("resolved");
  expect((await inbound(update("y", original), { gh: fake.gh })).out.reply).toContain("Which alert");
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

import { describe, expect, mock, test } from "bun:test";
import { readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { auditGate, auditInbound, readAudit } from "../../src/core/audit";
import { readState } from "../../src/core/state";
import { run } from "../../src/commands/reconcile";
import { runGate } from "../../src/commands/gate";
import { run as state } from "../../src/commands/state";
import { parseMarkers } from "../../src/gate/reconcile";
import { ctx, fakeGh, policyFile, PR_URL, useTempState } from "./helpers";

useTempState();

const args = (markers: string, position = 1) =>
  ["--thread", "t1", "--markers", markers, "--position", String(position)];
const send = async () => ({ messageId: 1 });
const action = (kind: "merge" | "approve" | "answer", threadId = "t1") =>
  auditGate({ threadId, saw: "fixture", did: `allowed ${kind}`, rule: "fixture", outcome: "done" }, kind);

describe("buddy reconcile", () => {
  test("accepts completed approve, answer and relay markers for that thread", async () => {
    const a = await action("approve");
    const b = await action("answer");
    const c = await auditInbound({ threadId: "t1", saw: "fixture", did: "relay owner message", rule: "inbound.relay", outcome: "done" }, "relay");
    const r = await run(args([a.id, b.id, c.id].join(",")), send);
    expect(r).toEqual({ exit: 0, out: { ok: true, thread: "t1", checked: 3 } });
    expect((await readState()).paused).toBe(false);
    expect(await readAudit()).toHaveLength(3);
  });

  test("rejects missing, unrelated, unsuccessful, and wrong-thread audit entries and sends one urgent alert", async () => {
    const wrongThread = await action("approve", "t2");
    const unrelated = await auditGate({ threadId: "t1", saw: "fixture", did: "merged", rule: "fixture", outcome: "done" });
    const would = await auditGate({ threadId: "t1", saw: "fixture", did: "allowed answer", rule: "answer_questions=auto", outcome: "would" }, "answer");
    const markers = ["ghost", wrongThread.id, unrelated.id, would.id];
    const messages: string[] = [];
    const r = await run(args(markers.join(",")), async (text) => {
      messages.push(text);
      return { messageId: 1 };
    });
    expect(r.exit).toBe(2);
    expect(r.out).toMatchObject({ ok: false, unknown: markers, paused: true });
    expect((await readState()).paused).toBe(true);
    expect((await readAudit()).at(-1)).toMatchObject({ threadId: "t1", rule: "reconcile" });
    expect(messages).toHaveLength(1);
    expect(messages[0]).toContain("Urgent");
  });

  test.each([false, true])("a marker used twice pauses (same batch: %s)", async (sameBatch) => {
    const a = await action("answer");
    if (!sameBatch) expect((await run(args(a.id), send)).exit).toBe(0);
    const r = await run(args(sameBatch ? `${a.id},${a.id}` : a.id, 2), send);
    expect(r).toMatchObject({ exit: 2, out: { unknown: [a.id], paused: true } });
  });

  test("an empty marker list is ok; missing flags are errors", async () => {
    expect((await run(args("", 2), send)).exit).toBe(0);
    expect((await readState()).threads.t1).toEqual({ autoCount: 0, reconciledPosition: 2, reconciledMarkers: [] });
    await expect(run(["--thread", "t1", "--markers", ""])).rejects.toThrow();
    await expect(run(["--thread", "t1"])).rejects.toThrow();
    await expect(run(["--markers", "a"])).rejects.toThrow();
  });

  test.each(["-1", "1.5", "9007199254740992"])("rejects invalid positions (%s) before any write or send", async (value) => {
    const send = mock(async () => ({ messageId: 1 }));
    const message = /^Usage: Expected a non-negative integer position$/;
    await expect(run(["--thread", "t1", "--markers", "ghost", `--position=${value}`], send)).rejects.toThrow(message);
    await expect(run(["--thread", "t1", `--skip-to=${value}`], send)).rejects.toThrow(message);
    expect(await readdir(ctx.dir)).toEqual([]);
    expect(send).not.toHaveBeenCalled();
  });

  test.each([
    [" #b,a,,", ["b", "a"]],
    ["b a", ["b", "a"]],
    [" #b,\ta\n#c b ,,", ["b", "a", "c", "b"]],
    ["", []],
    ["#", ["missing"]],
  ])("parseMarkers(%j) preserves marker order and duplicates", (raw, expected) => {
    expect(parseMarkers(raw)).toEqual(expected);
  });

  test("works through the real CLI without requiring Telegram for an empty list", async () => {
    const child = Bun.spawn([process.execPath, "--no-env-file", join(import.meta.dir, "../../bin/buddy"), "reconcile", ...args("")], {
      cwd: ctx.dir, env: { HOME: ctx.dir, MYBUDDY_STATE_DIR: ctx.dir }, stdout: "pipe", stderr: "pipe",
    });
    const [exit, out] = await Promise.all([child.exited, new Response(child.stdout).text()]);
    expect(exit).toBe(0);
    expect(JSON.parse(out)).toMatchObject({ ok: true, checked: 0 });
  });
});

test("concurrent retries advance a checkpoint only once", async () => {
  const a = await action("merge");
  const results = await Promise.all([run(args(a.id), send), run(args(a.id), send)]);
  expect(results.map((r) => r.exit)).toEqual([0, 0]);
  expect(results.filter((r) => "replayed" in r.out)).toHaveLength(1);
  expect((await readState()).paused).toBe(false);
  expect((await readState()).threads.t1.reconciledMarkers).toEqual([a.id]);
});

test.each([
  ["sweep.relay", "relay merge confirmation"],
  ["inbound.relay", "relay owner message"],
  ["approve_work=auto count 1/3", "allowed approve"],
])("buddy log cannot forge a %s marker", async (rule, did) => {
  const { run: log } = await import("../../src/commands/log");
  const entry = await log(["--thread", "t1", "--saw", "fixture", "--rule", rule, "--did", did, "--outcome", "done"]);
  const { id } = entry.out as { id: string };
  expect(entry.out).toMatchObject({ origin: "agent" });
  const result = await run(args(id), send);
  expect(result.exit).toBe(2);
  expect((await readState()).paused).toBe(true);
});

test("same-position marker retry is safe and saves the position with the marker", async () => {
  const a = await action("answer");
  expect((await run(args(a.id, 10), send)).exit).toBe(0);
  for (const pos of [10, 9]) expect(await run(args(a.id, pos), send)).toMatchObject({ exit: 0, out: { replayed: true } });
  expect((await readState()).threads.t1).toMatchObject({ reconciledPosition: 10, reconciledMarkers: [a.id] });
});

test("legacy entries with no origin default to agent and cannot authorize a post", async () => {
  const id = "00000000-0000-0000-0000-000000000001";
  await writeFile(join(ctx.dir, "audit.jsonl"), JSON.stringify({
    id, at: new Date().toISOString(), threadId: "t1", saw: "fixture",
    did: "allowed approve", rule: "approve_work=auto count 1/3", action: "approve", outcome: "done",
  }) + "\n");
  expect((await readAudit())[0].origin).toBe("agent");
  expect((await run(args(id), send)).exit).toBe(2);
  expect((await readState()).paused).toBe(true);
});

test("a failed batch preserves both the previous checkpoint and marker set", async () => {
  const a = await action("approve");
  const b = await action("answer");
  expect((await run(args(a.id, 7), send)).exit).toBe(0);
  expect(await run(args(`${b.id} ghost`, 8), send)).toMatchObject({
    exit: 2, out: { unknown: ["ghost"], paused: true },
  });
  expect((await readState()).threads.t1).toMatchObject({ reconciledPosition: 7, reconciledMarkers: [a.id] });
});

test("a confirmed sweep merge is reconcilable only in its linked thread", async () => {
  const fake = fakeGh();
  const result = await runGate(["merge", "--pr", PR_URL, "--project", "studio", "--thread", "t1"],
    { gh: fake.gh, policyPath: await policyFile() });
  const out = result.out as { merged: boolean; marker: string; auditId: string };
  expect(result.exit).toBe(0);
  expect(out).toMatchObject({ merged: true, marker: `[mybuddy #${out.auditId}]` });
  expect((await readAudit()).at(-1)).toMatchObject({ origin: "gate", action: "merge", outcome: "done", threadId: "t1" });
  expect((await run(args(out.auditId), send)).exit).toBe(0);
  expect((await run(["--thread", "t2", "--markers", out.auditId, "--position", "1"], send)).exit).toBe(2);
});

test("buddy log has no origin or action override", async () => {
  const { run: log } = await import("../../src/commands/log");
  for (const flag of ["--origin", "--action"]) {
    await expect(log(["--saw", "fixture", "--did", "allowed approve", "--rule", "fixture", "--outcome", "done", flag, "gate"]))
      .rejects.toThrow();
  }
  expect(await readAudit()).toEqual([]);
});

test("an alarming merge with a thread returns no usable marker", async () => {
  const fake = fakeGh({ views: [{}, {}, { baseRefName: "release" }] });
  const result = await runGate(["merge", "--pr", PR_URL, "--project", "studio", "--thread", "t1"],
    { gh: fake.gh, policyPath: await policyFile() });
  expect(result).toMatchObject({ exit: 1, out: { merged: true, alarm: "merged into unexpected base" } });
  expect(result.out).not.toHaveProperty("marker");
  const entry = (await readAudit()).at(-1)!;
  expect(entry).toMatchObject({ origin: "gate", outcome: "error", threadId: "t1" });
  expect((await run(args(entry.id), send)).exit).toBe(2);
});

test("a sweep cut off after reconcile still handles the same thread on the next run", async () => {
  const prior = await action("answer");
  const latest = 0;
  expect((await run(args(prior.id, latest), send)).exit).toBe(0);
  // The first sweep stops before taking an action or calling state set-position.
  const pending = (await readState()).threads.t1;
  expect(pending.lastPosition).toBeUndefined();
  expect(pending).toMatchObject({ reconciledPosition: latest, reconciledMarkers: [prior.id] });
  expect(await state(["check-position", "t1", String(latest)])).toEqual({
    exit: 0, out: { status: "new", lastPosition: null, reconciledPosition: latest },
  });

  // The disposition includes position zero again. Marker collection starts after
  // reconciledPosition, so the retry submits an empty batch.
  expect(await run(args("", latest), send)).toMatchObject({ exit: 0, out: { replayed: true } });
  expect((await readState()).paused).toBe(false);

  // A fresh decision finishes on the second run, then advances lastPosition.
  const decision = await runGate(["approve", "--thread", "t1", "--project", "studio", "--summary", "Complete fixture disposition"],
    { policyPath: await policyFile() });
  expect(decision).toMatchObject({ exit: 0, out: { allowed: true } });
  expect((await readState()).threads.t1.lastPosition).toBeUndefined();
  expect((await state(["set-position", "t1", String(latest)])).exit).toBe(0);
  expect((await readState()).threads.t1).toMatchObject({ lastPosition: latest, reconciledPosition: latest });
  expect(await state(["check-position", "t1", String(latest)])).toEqual({
    exit: 0, out: { status: "unchanged", lastPosition: latest, reconciledPosition: latest },
  });
});

test("operator skip advances only the marker checkpoint and records agent provenance", async () => {
  const prior = await action("answer");
  expect((await run(args(prior.id, 4), send)).exit).toBe(0);
  expect((await run(args("ghost", 9), send)).exit).toBe(2);
  const skip = await run(["--thread", "t1", "--skip-to", "9"], async () => {
    throw new Error("skip must not send Telegram");
  });
  expect(skip).toMatchObject({ exit: 0, out: { reconciledPosition: 9, paused: true } });
  const saved = await readState();
  expect(saved.paused).toBe(true);
  expect(saved.threads.t1).toMatchObject({ reconciledPosition: 9, reconciledMarkers: [prior.id] });
  expect(saved.threads.t1.lastPosition).toBeUndefined();
  const entry = (await readAudit()).at(-1)!;
  expect(entry).toMatchObject({ origin: "agent", outcome: "done", rule: "reconcile.skip", threadId: "t1" });
  expect(entry).not.toHaveProperty("action");
  expect(await run(args("", 9), send)).toMatchObject({ exit: 0, out: { replayed: true } });
});

test("state set-position refuses to claim uninspected work was handled", async () => {
  expect((await run(args("", 8), send)).exit).toBe(0);
  expect((await state(["set-position", "t1", "9"])).exit).toBe(2);
  expect((await readState()).threads.t1).toEqual({ autoCount: 0, reconciledPosition: 8, reconciledMarkers: [] });
});

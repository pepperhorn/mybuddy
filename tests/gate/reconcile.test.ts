import { describe, expect, test } from "bun:test";
import { join } from "node:path";
import { audit, readAudit } from "../../src/core/audit";
import { readState } from "../../src/core/state";
import { run } from "../../src/commands/reconcile";
import { parseMarkers } from "../../src/gate/reconcile";
import { ctx, useTempState } from "./helpers";

useTempState();

const action = (did: string, rule: string, threadId = "t1", outcome = "done" as const) =>
  audit({ threadId, saw: "fixture", did, rule, outcome });

describe("buddy reconcile", () => {
  test("accepts completed approve, answer and relay markers for that thread", async () => {
    const a = await action("allowed approve", "approve_work=auto count 1/3");
    const b = await action("answer relayed for Shaun (alert a123)", "human:a123");
    const c = await action("relay owner message", "inbound.relay");
    const r = await run(["--thread", "t1", "--markers", [a.id, b.id, c.id].join(",")]);
    expect(r).toEqual({ exit: 0, out: { ok: true, thread: "t1", checked: 3 } });
    expect((await readState()).paused).toBe(false);
    expect(await readAudit()).toHaveLength(3);
  });

  test("rejects missing, unrelated, unsuccessful, and wrong-thread audit entries and sends one urgent alert", async () => {
    const wrongThread = await action("allowed approve", "approve_work=auto count 1/3", "t2");
    const unrelated = await action("Sent Telegram alert", "telegram.alert");
    const would = await audit({ threadId: "t1", saw: "fixture", did: "allowed answer", rule: "answer_questions=auto", outcome: "would" });
    const markers = ["ghost", wrongThread.id, unrelated.id, would.id];
    const messages: string[] = [];
    const r = await run(["--thread", "t1", "--markers", markers.join(",")], async (text) => {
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
    const a = await action("allowed answer", "answer_questions=auto count 1/3");
    if (!sameBatch) expect((await run(["--thread", "t1", "--markers", a.id])).exit).toBe(0);
    const r = await run(["--thread", "t1", "--markers", sameBatch ? `${a.id},${a.id}` : a.id],
      async () => ({ messageId: 1 }));
    expect(r).toMatchObject({ exit: 2, out: { unknown: [a.id], paused: true } });
  });

  test("an empty marker list is ok; missing flags are errors", async () => {
    expect((await run(["--thread", "t1", "--markers", ""])).exit).toBe(0);
    await expect(run(["--thread", "t1"])).rejects.toThrow();
    await expect(run(["--markers", "a"])).rejects.toThrow();
  });

  test("parseMarkers trims and strips #, preserving duplicates", () => {
    expect(parseMarkers(" #a, b ,a,,")).toEqual(["a", "b", "a"]);
  });

  test("works through the real CLI without requiring Telegram for an empty list", async () => {
    const child = Bun.spawn([process.execPath, join(import.meta.dir, "../../bin/buddy"), "reconcile", "--thread", "t1", "--markers", ""], {
      cwd: ctx.dir, env: { ...process.env, MYBUDDY_STATE_DIR: ctx.dir }, stdout: "pipe", stderr: "pipe",
    });
    const [exit, out] = await Promise.all([child.exited, new Response(child.stdout).text()]);
    expect(exit).toBe(0);
    expect(JSON.parse(out)).toMatchObject({ ok: true, checked: 0 });
  });
});

test("a concurrent reuse of a valid marker can be accepted only once", async () => {
  const a = await action("relay merge confirmation", "sweep.relay");
  const args = ["--thread", "t1", "--markers", a.id];
  const send = async () => ({ messageId: 1 });
  const results = await Promise.all([run(args, send), run(args, send)]);
  expect(results.map((r) => r.exit).sort()).toEqual([0, 2]);
  expect((await readState()).paused).toBe(true);
});

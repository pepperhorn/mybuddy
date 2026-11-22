import { describe, expect, test } from "bun:test";
import { join } from "node:path";
import { audit, readAudit } from "../../src/core/audit";
import { readState } from "../../src/core/state";
import { run } from "../../src/commands/reconcile";
import { parseMarkers } from "../../src/gate/reconcile";
import { ctx, useTempState } from "./helpers";

useTempState();

describe("buddy reconcile", () => {
  test("known markers are ok and change nothing", async () => {
    const a = await audit({ saw: "s", did: "d", rule: "r", outcome: "done" });
    const b = await audit({ saw: "s", did: "d", rule: "r", outcome: "done" });
    const r = await run(["--thread", "t1", "--markers", `${a.id},${b.id}`]);
    expect(r).toEqual({ exit: 0, out: { ok: true, thread: "t1", checked: 2 } });
    expect((await readState()).paused).toBe(false);
    expect(await readAudit()).toHaveLength(2);
  });

  test("an unknown marker pauses, audits, and exits 2", async () => {
    const a = await audit({ saw: "s", did: "d", rule: "r", outcome: "done" });
    const r = await run(["--thread", "t1", "--markers", `${a.id}, #ghost ,${a.id}`]);
    expect(r.exit).toBe(2);
    expect(r.out).toMatchObject({ ok: false, unknown: ["ghost"], paused: true });
    expect((await readState()).paused).toBe(true);
    const log = await readAudit();
    expect(log.at(-1)).toMatchObject({ threadId: "t1", rule: "reconcile" });
    expect(log.at(-1)?.saw).toContain("ghost");
  });

  test("an empty marker list is ok; missing flags are errors", async () => {
    expect((await run(["--thread", "t1", "--markers", ""])).exit).toBe(0);
    await expect(run(["--thread", "t1"])).rejects.toThrow();
    await expect(run(["--markers", "a"])).rejects.toThrow();
  });

  test("parseMarkers trims, strips #, dedupes", () => {
    expect(parseMarkers(" #a, b ,a,,")).toEqual(["a", "b"]);
  });

  test("works through the real CLI (exit code and JSON)", async () => {
    const child = Bun.spawn([process.execPath, join(import.meta.dir, "../../bin/buddy"), "reconcile", "--thread", "t1", "--markers", "nope"], {
      cwd: ctx.dir, env: { ...process.env, MYBUDDY_STATE_DIR: ctx.dir }, stdout: "pipe", stderr: "pipe",
    });
    const [exit, out] = await Promise.all([child.exited, new Response(child.stdout).text()]);
    expect(exit).toBe(2);
    expect(JSON.parse(out)).toMatchObject({ ok: false, unknown: ["nope"] });
  });
});

import { describe, expect, test } from "bun:test";
import { createAlert } from "../../src/core/alerts";
import { readAudit } from "../../src/core/audit";
import { readState, withState } from "../../src/core/state";
import { runGate } from "../../src/commands/gate";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { ctx, policyFile, useTempState } from "./helpers";

useTempState();

const args = (kind: "approve" | "answer", extra: string[] = [], thread = "t1") =>
  [kind, "--thread", thread, "--project", "app", "--summary", "agent asked X", ...extra];

const codes = new Map<string, string>();

/** Creates an alert and a code file for it. Returns the flags a human relay passes. */
async function alertFor(type: "approve" | "answer" | "merge", threadId = "t1") {
  const { id, code } = await withState((s) => {
    const r = createAlert(s, {
      threadId, project: "app", kind: "approval", fingerprint: `f${type}${threadId}${Math.random()}`,
      action: type === "answer" ? { type, requestId: "r1" } : type === "approve" ? { type } : { type, prUrl: "https://github.com/a/b/pull/1", headSha: "x" },
    });
    return { id: r.alert.id, code: r.code };
  });
  const file = join(ctx.dir, `code-${id}`);
  await writeFile(file, code + "\n");
  codes.set(id, code);
  return { id, file, flags: ["--human", "--alert", id, "--code-file", file] };
}

describe("gate approve / answer", () => {
  const live = () => policyFile("dry_run: false\n");

  test("allows under auto, returns a marker that is the audit id", async () => {
    const r = await runGate(args("approve"), { policyPath: await live() });
    expect(r.exit).toBe(0);
    const out = r.out as { allowed: boolean; marker: string; auditId: string };
    expect(out.allowed).toBe(true);
    expect(out.marker).toBe(`[mybuddy #${out.auditId}]`);
    const log = await readAudit();
    expect(log).toHaveLength(1);
    expect(log[0]).toMatchObject({ id: out.auditId, outcome: "done", threadId: "t1", project: "app", saw: "agent asked X" });
  });

  test("the 4th automatic action in a thread is refused; approvals and answers share the cap", async () => {
    const policyPath = await live();
    const results = [
      await runGate(args("approve"), { policyPath }),
      await runGate(args("answer"), { policyPath }),
      await runGate(args("approve"), { policyPath }),
      await runGate(args("answer"), { policyPath }),
    ];
    expect(results.map((r) => r.exit)).toEqual([0, 0, 0, 2]);
    expect(results[3].out).toMatchObject({ allowed: false, cap: true });
    // Another thread has its own count.
    expect((await runGate(args("approve", [], "t2"), { policyPath })).exit).toBe(0);
    expect((await readAudit()).filter((e) => e.outcome === "refused")).toHaveLength(1);
  });

  test("--human skips the cap, resets the count, resolves the alert, and still audits", async () => {
    const policyPath = await live();
    for (let i = 0; i < 3; i++) await runGate(args("approve"), { policyPath });
    const { id, flags } = await alertFor("approve");
    const r = await runGate(args("approve", flags), { policyPath });
    expect(r).toMatchObject({ exit: 0, out: { allowed: true, human: true } });
    const s = await readState();
    expect(s.threads.t1.autoCount).toBe(0);
    expect(s.threads.t1.lastHumanAt).toBeDefined();
    expect(s.alerts[id].status).toBe("resolved");
    expect((await runGate(args("approve"), { policyPath })).exit).toBe(0);
    expect((await readAudit()).at(-2)?.rule).toBe(`human:${id}`);
  });

  test("--human skips capability mode and dry run, but not pause", async () => {
    const policyPath = await policyFile("dry_run: true\ndefaults:\n  approve_work: off\n");
    const a = await alertFor("approve");
    expect((await runGate(args("approve", a.flags), { policyPath })).exit).toBe(0);
    const b = await alertFor("answer");
    await withState((s) => { s.paused = true; });
    expect((await runGate(args("answer", b.flags), { policyPath })).exit).toBe(2);
  });

  test("--human needs an open alert of the right kind for this thread", async () => {
    const policyPath = await live();
    const other = await alertFor("approve", "t9");
    const wrongKind = await alertFor("merge");
    const unknown = { flags: ["--human", "--alert", "a999", "--code-file", other.file] };
    for (const a of [unknown, other, wrongKind]) {
      expect((await runGate(args("approve", a.flags), { policyPath })).exit).toBe(2);
    }
    const ok = await alertFor("approve");
    expect((await runGate(args("approve", ok.flags), { policyPath })).exit).toBe(0);
    // Replaying a resolved alert does not reset the cap again.
    expect((await runGate(args("approve", ok.flags), { policyPath })).exit).toBe(2);
    await expect(runGate(args("approve", ["--human"]), { policyPath })).rejects.toThrow();
    await expect(runGate(args("approve", ["--alert", ok.id]), { policyPath })).rejects.toThrow();
  });

  test("refuses when paused", async () => {
    await withState((s) => { s.paused = true; });
    const r = await runGate(args("answer"), { policyPath: await live() });
    expect(r.exit).toBe(2);
    expect((await readAudit())[0]?.outcome).toBe("refused");
  });

  test("auto and refused answers cannot mint proof even with explicit decision text", async () => {
    const deps = { policyPath: await live(), decisionText: "yes" };
    const { flags } = await alertFor("answer");
    expect((await runGate(args("answer"), deps)).exit).toBe(0);
    expect((await runGate(args("answer", flags), deps)).exit).toBe(2);
    for (const { ownerProven, alertId, decision } of await readAudit()) {
      expect([ownerProven, alertId, decision]).toEqual([undefined, undefined, undefined]);
    }
  });

  test("capability off refuses; ask returns ask: true without counting", async () => {
    const off = await runGate(args("answer"), { policyPath: await policyFile("dry_run: false\ndefaults:\n  answer_questions: off\n") });
    expect(off.exit).toBe(2);
    expect(off.out).toMatchObject({ allowed: false });
    const ask = await runGate(args("approve"), { policyPath: await policyFile("dry_run: false\ndefaults:\n  approve_work: ask\n") });
    expect(ask).toMatchObject({ exit: 2, out: { allowed: false, ask: true } });
    expect((await readState()).threads.t1?.autoCount ?? 0).toBe(0);
    expect((await readAudit()).map((e) => e.outcome)).toEqual(["refused", "asked"]);
  });

  test("dry run audits 'would' and does not bump the count", async () => {
    const policyPath = await policyFile("dry_run: true\n");
    for (let i = 0; i < 5; i++) {
      expect(await runGate(args("approve"), { policyPath })).toMatchObject({ exit: 0, out: { allowed: false, dryRun: true } });
    }
    expect((await readState()).threads.t1?.autoCount ?? 0).toBe(0);
    expect((await readAudit()).every((e) => e.outcome === "would")).toBe(true);
  });

  test("the state override beats the policy's dry_run", async () => {
    await withState((s) => { s.dryRunOverride = true; });
    expect((await runGate(args("approve"), { policyPath: await live() })).out).toMatchObject({ dryRun: true });
  });

  test("a per-project cap is honoured", async () => {
    const policyPath = await policyFile("dry_run: false\nprojects:\n  app:\n    auto_cap: 1\n");
    expect((await runGate(args("approve"), { policyPath })).exit).toBe(0);
    expect((await runGate(args("approve"), { policyPath })).exit).toBe(2);
  });

  test("missing options are errors", async () => {
    await expect(runGate(["approve", "--thread", "t1"], { policyPath: await live() })).rejects.toThrow();
    await expect(runGate(["nope"], {})).rejects.toThrow();
  });
});

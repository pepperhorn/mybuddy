// One block per finding in review round 3 of PR #2. Each test reproduces the reviewer's probe.
import { describe, expect, test } from "bun:test";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createAlert } from "../../src/core/alerts";
import { readAudit } from "../../src/core/audit";
import { readState, withState } from "../../src/core/state";
import { runGate } from "../../src/commands/gate";
import { ctx, FAIL, fakeGh, isMeta, PASS, PENDING, PR_URL, policyFile, SHA, useTempState } from "./helpers";

useTempState();

const merge = async (fake: ReturnType<typeof fakeGh>, extra: string[] = []) =>
  runGate(["merge", "--pr", PR_URL, "--project", "app", ...extra], { gh: fake.gh, policyPath: await policyFile() });

async function mergeAlert() {
  const { id, code } = await withState((s) => {
    const r = createAlert(s, { threadId: "t1", project: "app", kind: "merge", fingerprint: "f", action: { type: "merge", prUrl: PR_URL, headSha: SHA } });
    return { id: r.alert.id, code: r.code };
  });
  const file = join(ctx.dir, "code");
  await writeFile(file, code + "\n");
  return { id, flags: ["--alert", id, "--code-file", file] };
}

describe("finding 1: checks and threads are re-read inside the lock, for the same head", () => {
  test("a verified-human call with a check that went pending after the first read is refused (the reviewer's probe)", async () => {
    const a = await mergeAlert();
    const fake = fakeGh({ runsAt: [[PASS], [PENDING]] });
    const r = await merge(fake, a.flags);
    expect(r.exit).toBe(2);
    expect(JSON.stringify(r.out)).toContain("check(s) pending");
    expect(fake.merges).toHaveLength(0);
    expect((await readState()).alerts[a.id].status).toBe("open");
    expect((await readAudit()).map((e) => e.outcome)).toEqual(["refused"]);
  });

  test("a check that went failed is refused in both modes", async () => {
    const human = await mergeAlert();
    for (const extra of [[], human.flags]) {
      const fake = fakeGh({ runsAt: [[PASS], [FAIL]] });
      expect((await merge(fake, extra)).exit).toBe(2);
      expect(fake.merges).toHaveLength(0);
    }
  });

  test("an auto call with a review thread that reopened after the first read is refused (the reviewer's probe)", async () => {
    const fake = fakeGh({ threadsAt: [[[{ resolved: true }]], [[{ resolved: false }]]] });
    const r = await merge(fake);
    expect(r.exit).toBe(2);
    expect(JSON.stringify(r.out)).toContain("unresolved review thread");
    expect(fake.merges).toHaveLength(0);
  });

  test("a reopened thread does not block a verified human (threads are waived)", async () => {
    const a = await mergeAlert();
    const fake = fakeGh({ threadsAt: [[[{ resolved: true }]], [[{ resolved: false }]]] });
    expect((await merge(fake, a.flags)).exit).toBe(0);
    // Auto-only: the human path never even re-reads threads.
    expect(fake.calls.filter((c) => c.some((x) => x.startsWith("query=") && x.includes("reviewThreads")))).toHaveLength(1);
  });

  test("the refresh happens before the pre-merge metadata check and the merge, and reads the same head", async () => {
    const fake = fakeGh();
    await merge(fake);
    const at = (pred: (c: string[]) => boolean, nth: number) => fake.calls.map((c, i) => (pred(c) ? i : -1)).filter((i) => i >= 0)[nth];
    const secondChecks = at((c) => c.some((x) => x.includes(`/commits/${SHA}/check-runs`)), 1);
    const secondMeta = at(isMeta, 1);
    const mergeAt = at((c) => c[1] === "merge", 0);
    expect(secondChecks).toBeLessThan(secondMeta);
    expect(secondMeta).toBeLessThan(mergeAt);
    expect(fake.merges[0]).toContain(SHA);
  });

  test("a failed refresh read is audited as an error and nothing merges", async () => {
    let reads = 0;
    const fake = fakeGh({ intercept: (a) => (a.some((x) => x.includes("/check-runs")) && ++reads === 2 ? { code: 1, stdout: "", stderr: "x" } : undefined) });
    await expect(merge(fake)).rejects.toThrow("Could not revalidate");
    expect(fake.merges).toHaveLength(0);
    expect((await readAudit())[0]).toMatchObject({ outcome: "error" });
  });
});

describe("finding 2: the merge outcome is read back after every attempt", () => {
  test("the merge call does only the merge: no --delete-branch", async () => {
    const fake = fakeGh();
    await merge(fake);
    expect(fake.merges[0]).not.toContain("--delete-branch");
  });

  test("CLI exits non-zero but the PR is merged into the expected base: done, linked, with cleanup (the reviewer's probe, expected base)", async () => {
    const fake = fakeGh({ mergeCode: 1, mergeLands: true });
    const r = await merge(fake);
    expect(r).toMatchObject({ exit: 0, out: { merged: true, cleanup: "deleted" } });
    const log = await readAudit();
    expect(log.map((e) => e.outcome)).toEqual(["asked", "done"]);
    expect(log[1].did).toContain(`attempt ${log[0].id}`);
    expect(log[1].did).toContain("non-zero");
    expect(fake.deletes).toHaveLength(1);
  });

  test("CLI exits non-zero and the PR is merged into another base: alarm, exit 1, linked error (the reviewer's probe)", async () => {
    const fake = fakeGh({ mergeCode: 1, mergeLands: true, views: [{}, {}, { baseRefName: "release" }] });
    const r = await merge(fake);
    expect(r).toMatchObject({ exit: 1, out: { merged: true, alarm: "merged into unexpected base" } });
    const log = await readAudit();
    expect(log.map((e) => e.outcome)).toEqual(["asked", "error"]);
    expect(log[1].did).toContain(`attempt ${log[0].id}`);
    expect(fake.deletes).toHaveLength(0);
  });

  test("zero exit but the read-back shows not merged: merged false, linked error, no cleanup", async () => {
    const fake = fakeGh({ mergeCode: 0, mergeLands: false });
    const r = await merge(fake);
    expect(r).toMatchObject({ exit: 1, out: { merged: false, cliExit: "ok" } });
    const log = await readAudit();
    expect(log.map((e) => e.outcome)).toEqual(["asked", "error"]);
    expect(log[1].did).toContain("not merged");
    expect(fake.deletes).toHaveLength(0);
  });

  test("a failed read-back is unconfirmed, whatever the exit code", async () => {
    for (const mergeCode of [0, 1]) {
      let metas = 0;
      const fake = fakeGh({ mergeCode, intercept: (a) => (isMeta(a) && ++metas === 3 ? { code: 1, stdout: "", stderr: "x" } : undefined) });
      const r = await merge(fake);
      expect(r).toMatchObject({ exit: 1, out: { merged: "unknown", alarm: "merge outcome unconfirmed" } });
      expect(fake.deletes).toHaveLength(0);
    }
    const log = await readAudit();
    expect(log.map((e) => e.outcome)).toEqual(["asked", "error", "asked", "error"]);
  });

  test("a human alert is resolved once the merge is confirmed, not before", async () => {
    const a = await mergeAlert();
    await merge(fakeGh({ mergeCode: 0, mergeLands: false }), a.flags);
    expect((await readState()).alerts[a.id].status).toBe("open");
    await merge(fakeGh(), a.flags);
    expect((await readState()).alerts[a.id].status).toBe("resolved");
  });

  test("branch cleanup runs only after a confirmed merge, same-repo, via the host-pinned API", async () => {
    const fake = fakeGh({ view: { headRefName: "feature/my branch" } });
    const r = await merge(fake);
    expect(r.out).toMatchObject({ cleanup: "deleted" });
    expect(fake.deletes).toEqual([["api", "--hostname", "github.com", "-X", "DELETE", "repos/acme/app/git/refs/heads/feature/my%20branch"]]);
    const order = fake.calls.map((c) => (c[1] === "merge" ? "merge" : c.includes("DELETE") ? "delete" : ""));
    expect(order.indexOf("delete")).toBeGreaterThan(order.indexOf("merge"));
  });

  test("cleanup fails after a confirmed merge: reported and audited, exit and outcome unchanged", async () => {
    const fake = fakeGh({ deleteCode: 1 });
    const r = await merge(fake);
    expect(r).toMatchObject({ exit: 0, out: { merged: true, cleanup: "failed" } });
    const log = await readAudit();
    expect(log.map((e) => e.outcome)).toEqual(["asked", "done", "error"]);
    expect(log[2].did).toContain("branch cleanup failed");
    expect(log[1].did).toContain(`attempt ${log[0].id}`);
  });

  test("cleanup is never called for a fork branch or the default branch", async () => {
    const fork = fakeGh({ view: { isCrossRepository: true } });
    expect((await merge(fork)).out).toMatchObject({ merged: true, cleanup: "skipped" });
    expect(fork.deletes).toHaveLength(0);
    const onDefault = fakeGh({ view: { headRefName: "main" } });
    expect((await merge(onDefault)).out).toMatchObject({ merged: true, cleanup: "skipped" });
    expect(onDefault.deletes).toHaveLength(0);
    const defaultNamed = fakeGh({ view: { headRefName: "develop" }, defaultBranch: "develop", views: [{ baseRefName: "develop" }] });
    expect((await merge(defaultNamed)).out).toMatchObject({ cleanup: "skipped" });
    expect(defaultNamed.deletes).toHaveLength(0);
  });
});

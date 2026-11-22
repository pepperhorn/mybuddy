// One block per finding in review round 2 of PR #2. Each test reproduces the reviewer's probe.
import { appendFileSync, readFileSync } from "node:fs";
import { describe, expect, test } from "bun:test";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createAlert } from "../../src/core/alerts";
import { readAudit } from "../../src/core/audit";
import { withState } from "../../src/core/state";
import { runGate } from "../../src/commands/gate";
import { getPr } from "../../src/github/pr";
import { BASE_SHA, ctx, FAIL, fakeGh, isMeta, PASS, PENDING, PR_URL, policyFile, SHA, useTempState } from "./helpers";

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
  return ["--alert", id, "--code-file", file];
}

const auditPath = () => join(ctx.dir, "audit.jsonl");

describe("finding 1: checks come from the exact head commit", () => {
  test("rows for head B while the PR shows head A are refused, and A is what was asked for (the reviewer's probe)", async () => {
    const fake = fakeGh({ runsHeadSha: "b".repeat(40) });
    await expect(merge(fake)).rejects.toThrow("Could not collect pull request facts");
    expect(fake.merges).toHaveLength(0);
    const asked = fake.calls.flat().filter((x) => x.includes("/commits/"));
    expect(asked.length).toBe(1);
    expect(asked[0]).toContain(`/commits/${SHA}/check-runs`);
  });

  test("legacy statuses are read for the same commit and a status for another commit is refused", async () => {
    const fake = fakeGh();
    await getPr(PR_URL, fake.gh);
    expect(fake.calls.flat().some((x) => x.includes(`/commits/${SHA}/status`))).toBe(true);
    const other = fakeGh({ intercept: (a) => (a.some((x) => x.includes("/status")) ? { code: 0, stdout: JSON.stringify([{ sha: "b".repeat(40), state: "success", total_count: 0, statuses: [] }]), stderr: "" } : undefined) });
    await expect(getPr(PR_URL, other.gh)).rejects.toThrow("different commit");
  });

  test("total is runs plus statuses; success, neutral and skipped pass; unfinished is pending; the rest fails", async () => {
    const f = await getPr(PR_URL, fakeGh({
      runs: [PASS, { status: "completed", conclusion: "neutral" }, { status: "completed", conclusion: "skipped" }, PENDING, { status: "queued", conclusion: null }, { status: "completed", conclusion: null }, FAIL, { status: "completed", conclusion: "timed_out" }],
      statuses: [{ state: "success" }, { state: "pending" }, { state: "error" }, { state: "failure" }],
    }).gh);
    expect(f.checks).toEqual({ total: 12, passed: 4, failed: 4, pending: 4 });
  });

  test("a status alone counts; a count that does not match the rows is an error", async () => {
    expect((await getPr(PR_URL, fakeGh({ runs: [], statuses: [{ state: "success" }] }).gh)).checks).toEqual({ total: 1, passed: 1, failed: 0, pending: 0 });
    const short = fakeGh({ intercept: (a) => (a.some((x) => x.includes("/check-runs")) ? { code: 0, stdout: JSON.stringify([{ total_count: 2, check_runs: [{ head_sha: SHA, status: "completed", conclusion: "success" }] }]), stderr: "" } : undefined) });
    await expect(getPr(PR_URL, short.gh)).rejects.toThrow("incomplete");
  });
});

describe("finding 2: diff evidence by commit, and a final single-request check", () => {
  test("paths and size come from the compare of the exact base and head commits", async () => {
    const fake = fakeGh({ filePages: [[{ filename: "n.ts", status: "added", additions: 7, deletions: 2 }]] });
    const f = await getPr(PR_URL, fake.gh);
    expect(fake.calls.flat().some((x) => x.includes(`/compare/${BASE_SHA}...${SHA}`))).toBe(true);
    expect(f).toMatchObject({ baseSha: BASE_SHA, additions: 7, deletions: 2, filesComplete: true });
  });

  test("changing only the base commit after the facts were read is refused (the reviewer's probe)", async () => {
    const fake = fakeGh({ views: [{}, { baseRefOid: "d".repeat(40) }] });
    const r = await merge(fake);
    expect(r.exit).toBe(2);
    expect(JSON.stringify(r.out)).toContain("base commit changed before merge");
    expect(fake.merges).toHaveLength(0);
  });

  test("the pre-merge check is one request for metadata and default branch", async () => {
    const fake = fakeGh();
    await merge(fake);
    const metas = fake.calls.filter(isMeta);
    expect(metas).toHaveLength(3); // first read, pre-merge, post-merge
    for (const q of metas) expect(q.find((x) => x.startsWith("query="))).toMatch(/defaultBranchRef[\s\S]*pullRequest/);
  });

  test("incomplete evidence refuses auto but not a verified human", async () => {
    const fake = fakeGh({ view: { changedFiles: 9 } });
    expect((await merge(fake)).exit).toBe(2);
    expect(fake.merges).toHaveLength(0);
    const human = await merge(fakeGh({ view: { changedFiles: 9 } }), await mergeAlert());
    expect(human).toMatchObject({ exit: 0, out: { merged: true, mode: "human" } });
  });

  test("a retarget after the final PR view raises an alarm after the merge (the reviewer's probe)", async () => {
    const fake = fakeGh({ views: [{}, {}, { baseRefName: "release" }] });
    const r = await merge(fake);
    expect(r).toMatchObject({ exit: 1, out: { merged: true, alarm: "merged into unexpected base" } });
    expect(fake.merges).toHaveLength(1);
    const log = await readAudit();
    expect(log.at(-1)).toMatchObject({ outcome: "error" });
    expect(log.at(-1)?.did).toContain("unexpected base");
  });

  test("a failed post-merge read is an alarm, not a silent success", async () => {
    let metas = 0;
    const fake = fakeGh({ intercept: (a) => (isMeta(a) && ++metas === 3 ? { code: 1, stdout: "", stderr: "x" } : undefined) });
    expect(await merge(fake)).toMatchObject({ exit: 1, out: { merged: "unknown", alarm: "merge outcome unconfirmed" } });
    expect(fake.deletes).toHaveLength(0);
  });
});

describe("finding 3: the attempt is durable before the merge", () => {
  test("an audit append that fails before the merge stops the merge (the reviewer's probe)", async () => {
    await writeFile(auditPath(), '{"id":"truncated'); // no trailing newline: appends are refused
    const fake = fakeGh();
    await expect(merge(fake)).rejects.toThrow("nothing was merged");
    expect(fake.merges).toHaveLength(0);
  });

  test("the attempt entry is on disk when GitHub is called, and the completion references it", async () => {
    let seen = "";
    const fake = fakeGh({ intercept: (a) => { if (a[1] === "merge") seen = readFileSync(auditPath(), "utf8"); return undefined; } });
    const r = await merge(fake);
    expect(seen).toContain('"did":"merge attempt"');
    expect(seen).toContain('"outcome":"asked"');
    const log = await readAudit();
    expect(r.out).toMatchObject({ attemptId: log[0].id });
    expect(log[1].did).toContain(`attempt ${log[0].id}`);
  });

  test("a completion that cannot be written is reported, not hidden", async () => {
    const fake = fakeGh({ intercept: (a) => { if (a[1] === "merge") appendFileSync(auditPath(), "partial"); return undefined; } });
    const r = await merge(fake);
    expect(r).toMatchObject({ exit: 1, out: { merged: true, alarm: "completion not recorded" } });
    expect(fake.merges).toHaveLength(1);
  });
});

describe("finding 4: no diagnostic text produces zero checks", () => {
  test("an upstream error that says 'no checks reported' is an error (the reviewer's probe)", async () => {
    const fake = fakeGh({ intercept: (a) => (a.some((x) => x.includes("/check-runs")) ? { code: 1, stdout: "", stderr: "no checks reported on the 'main' branch" } : undefined) });
    await expect(merge(fake, await mergeAlert())).rejects.toThrow("Could not collect pull request facts");
    expect(fake.merges).toHaveLength(0);
  });

  test("gh pr checks is never used", async () => {
    const fake = fakeGh();
    await merge(fake);
    expect(fake.calls.some((c) => c[0] === "pr" && c[1] === "checks")).toBe(false);
    expect(await Bun.file(join(import.meta.dir, "../../src/github/pr.ts")).text()).not.toMatch(/no checks reported/i);
  });
});

describe("finding 5: usage failures of recognised actions are audited", () => {
  const cases: [string, string[]][] = [
    ["merge without --project", ["merge", "--pr", PR_URL]],
    ["merge with an alert and no code file", ["merge", "--pr", PR_URL, "--project", "app", "--alert", "a001"]],
    ["approve without --thread", ["approve", "--project", "app", "--summary", "s"]],
    ["answer with --human and no proof", ["answer", "--thread", "t1", "--project", "app", "--summary", "s", "--human"]],
    ["approve with a code file but no --human", ["approve", "--thread", "t1", "--project", "app", "--summary", "s", "--code-file", "/secret/path"]],
    ["a duplicate flag", ["merge", "--pr", PR_URL, "--pr", PR_URL, "--project", "app"]],
  ];

  test("each is an error entry with a fixed label and no raw arguments", async () => {
    for (const [, args] of cases) await expect(runGate(args, { gh: fakeGh().gh, policyPath: await policyFile() })).rejects.toThrow();
    const log = await readAudit();
    expect(log).toHaveLength(cases.length);
    for (const e of log) {
      expect(e.outcome).toBe("error");
      expect(e.did).toBe("usage error: invalid or missing options");
      expect(e.rule).toMatch(/^gate (merge|approve|answer)$/);
    }
    const text = JSON.stringify(log);
    for (const leaked of ["/secret/path", "a001", PR_URL, "--code-file"]) expect(text).not.toContain(leaked);
  });

  test("an unrecognised action is not audited", async () => {
    await expect(runGate(["nope"], {})).rejects.toThrow("Unknown gate command");
    expect(await readAudit()).toHaveLength(0);
  });
});

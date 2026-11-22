// One block per finding in the review of PR #2. Each test reproduces the reviewer's probe.
import { describe, expect, test } from "bun:test";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createAlert } from "../../src/core/alerts";
import { readAudit } from "../../src/core/audit";
import { readState, withState } from "../../src/core/state";
import { loadPolicy } from "../../src/core/policy";
import { runGate } from "../../src/commands/gate";
import { effectiveLimits } from "../../src/gate/action";
import { getPr, PrFactsError } from "../../src/github/pr";
import { ctx, fakeGh, isMeta, isThreads, PR_URL, policyFile, SHA, useTempState } from "./helpers";

useTempState();

const merge = async (fake: ReturnType<typeof fakeGh>, extra: string[] = [], url = PR_URL) =>
  runGate(["merge", "--pr", url, "--project", "app", ...extra], { gh: fake.gh, policyPath: await policyFile() });
const act = (kind: "approve" | "answer", extra: string[] = [], thread = "t1") =>
  [kind, "--thread", thread, "--project", "app", "--summary", "agent asked X", ...extra];

async function alert(type: "approve" | "answer", threadId = "t1") {
  const { id, code } = await withState((s) => {
    const r = createAlert(s, {
      threadId, project: "app", kind: "approval", fingerprint: `f${Math.random()}`,
      action: type === "answer" ? { type, requestId: "r1" } : { type },
    });
    return { id: r.alert.id, code: r.code };
  });
  const file = join(ctx.dir, `code-${id}`);
  await writeFile(file, code + "\n");
  return { id, code, file, flags: ["--human", "--alert", id, "--code-file", file] };
}

describe("finding 1: human approve/answer needs the alert code", () => {
  const policy = () => policyFile("dry_run: true\ndefaults:\n  approve_work: off\n  answer_questions: off\n");

  test("an alert id alone is not enough (the reviewer's probe)", async () => {
    const a = await alert("approve");
    await withState((s) => { s.threads.t1 = { lastPosition: 0, autoCount: 3 }; });
    await expect(runGate(act("approve", ["--human", "--alert", a.id]), { policyPath: await policy() })).rejects.toThrow();
    expect((await readState()).threads.t1.autoCount).toBe(3);
    expect((await readState()).alerts[a.id].status).toBe("open");
  });

  test("a wrong code is refused before the counter or alert changes, and is never logged", async () => {
    const a = await alert("approve");
    await withState((s) => { s.threads.t1 = { lastPosition: 0, autoCount: 3 }; });
    await writeFile(a.file, "wrong-code-value\n");
    const r = await runGate(act("approve", a.flags), { policyPath: await policy() });
    expect(r.exit).toBe(2);
    const s = await readState();
    expect(s.threads.t1.autoCount).toBe(3);
    expect(s.alerts[a.id].status).toBe("open");
    const text = JSON.stringify(r.out) + JSON.stringify(await readAudit());
    expect(text).not.toContain("wrong-code-value");
    expect(text).not.toContain(a.code);
  });

  test("the right code works, resets the count, and never reaches output, audit or state", async () => {
    const a = await alert("approve");
    await withState((s) => { s.threads.t1 = { lastPosition: 0, autoCount: 3 }; });
    const r = await runGate(act("approve", a.flags), { policyPath: await policy() });
    expect(r.exit).toBe(0);
    expect((await readState()).threads.t1.autoCount).toBe(0);
    for (const text of [JSON.stringify(r.out), JSON.stringify(await readAudit()), await readFile(join(ctx.dir, "state.json"), "utf8")]) {
      expect(text).not.toContain(a.code);
    }
  });

  test("a human answer is bound to the alert's stored request id", async () => {
    const a = await alert("answer");
    const wrong = await runGate(act("answer", [...a.flags, "--request", "r2"]), { policyPath: await policy() });
    expect(wrong.exit).toBe(2);
    expect((await readState()).alerts[a.id].status).toBe("open");
    const ok = await runGate(act("answer", [...a.flags, "--request", "r1"]), { policyPath: await policy() });
    expect(ok).toMatchObject({ exit: 0, out: { allowed: true, requestId: "r1" } });
  });

  test("the stored request id is returned even when --request is omitted; --request is answer-only", async () => {
    const a = await alert("answer");
    expect((await runGate(act("answer", a.flags), { policyPath: await policy() })).out).toMatchObject({ requestId: "r1" });
    const b = await alert("approve");
    await expect(runGate(act("approve", [...b.flags, "--request", "r1"]), { policyPath: await policy() })).rejects.toThrow();
  });

  test("an unreadable code file is audited as an error without the path", async () => {
    const a = await alert("approve");
    const missing = join(ctx.dir, "no-such-secret-file");
    await expect(runGate(act("approve", ["--human", "--alert", a.id, "--code-file", missing]), { policyPath: await policy() })).rejects.toThrow("Could not read the code file");
    const log = await readAudit();
    expect(log).toHaveLength(1);
    expect(log[0]).toMatchObject({ outcome: "error", did: "code file unreadable" });
    expect(JSON.stringify(log)).not.toContain("no-such-secret-file");
    expect((await readState()).alerts[a.id].status).toBe("open");
  });
});

describe("finding 2: facts and merge belong to one head and base", () => {
  test("review-thread pages are tagged with the head and base they were read at", async () => {
    const reviewThreads = { nodes: [], pageInfo: { hasNextPage: false, endCursor: null } };
    for (const tag of [{ headRefOid: "e".repeat(40) }, { baseRefName: "dev" }, { baseRefOid: "c".repeat(40) }]) {
      const stale = fakeGh({ threadsPullRequest: { headRefOid: SHA, baseRefOid: "ba5e000ba5e000ba5e000ba5e000ba5e000ba5e0", baseRefName: "main", reviewThreads, ...tag } });
      await expect(getPr(PR_URL, stale.gh)).rejects.toThrow("changed while");
    }
  });

  test("revalidation just before merging refuses a head, base, default-branch or draft change", async () => {
    // views: first read, then the pre-merge check.
    const cases: [Record<string, unknown>, string | string[] | undefined, string][] = [
      [{ headRefOid: "f".repeat(40) }, undefined, "head commit changed before merge"],
      [{ baseRefName: "dev" }, undefined, "base branch changed before merge"],
      [{ isDraft: true }, undefined, "pull request is a draft"],
      [{ state: "MERGED" }, undefined, "not OPEN"],
      [{}, ["main", "develop"], "default branch changed before merge"],
    ];
    for (const [second, defaultBranch, reason] of cases) {
      const fake = fakeGh({ views: [{}, second], defaultBranch });
      const r = await merge(fake);
      expect(r.exit).toBe(2);
      expect(JSON.stringify(r.out)).toContain(reason);
      expect(fake.merges).toHaveLength(0);
    }
    expect((await readAudit()).filter((e) => e.outcome === "refused")).toHaveLength(cases.length);
  });

  test("the head pin is kept and the merge happens only after revalidation", async () => {
    const fake = fakeGh();
    expect((await merge(fake)).exit).toBe(0);
    expect(fake.merges[0]).toContain(`--match-head-commit`);
    expect(fake.merges[0]).toContain(SHA);
    const metas = fake.calls.map((c, i) => (isMeta(c) ? i : -1)).filter((i) => i >= 0);
    const mergeAt = fake.calls.findIndex((c) => c[1] === "merge");
    expect(metas[1]).toBeLessThan(mergeAt);
  });

  test("a failed pre-merge read is audited as an error and nothing merges", async () => {
    let metas = 0;
    const fake = fakeGh({ intercept: (a) => (isMeta(a) && ++metas === 2 ? { code: 1, stdout: "", stderr: "boom-token" } : undefined) });
    await expect(merge(fake)).rejects.toThrow("Could not revalidate");
    expect(fake.merges).toHaveLength(0);
    expect((await readAudit())[0]).toMatchObject({ outcome: "error" });
    expect(JSON.stringify(await readAudit())).not.toContain("boom-token");
  });
});

describe("finding 3: the file list is proven complete or auto mode refuses", () => {
  const rename = (i: number) => ({ filename: `new${i}`, status: "renamed", previous_filename: `.github/workflows/old${i}.yml`, additions: 0, deletions: 0 });

  test("3,000 rename rows are incomplete: auto refuses (the reviewer's probe), human may proceed", async () => {
    const pages = Array.from({ length: 30 }, (_, p) => Array.from({ length: 100 }, (_, i) => rename(p * 100 + i)));
    const fake = fakeGh({ filePages: pages });
    const r = await merge(fake);
    expect(r.exit).toBe(2);
    expect(JSON.stringify(r.out)).toContain("incomplete");
    expect(fake.merges).toHaveLength(0);
    expect((await getPr(PR_URL, fakeGh({ filePages: pages }).gh)).filesComplete).toBe(false);
  });

  test("a count that does not reconcile with GitHub is incomplete, counted before de-duplicating", async () => {
    expect((await getPr(PR_URL, fakeGh({ view: { changedFiles: 5 } }).gh)).filesComplete).toBe(false);
    expect((await getPr(PR_URL, fakeGh({ view: { additions: 99 } }).gh)).filesComplete).toBe(false);
    const dup = [[{ filename: "a.ts", status: "modified", additions: 1, deletions: 0 }, { filename: "a.ts", status: "modified", additions: 1, deletions: 0 }]];
    const f = await getPr(PR_URL, fakeGh({ filePages: dup }).gh);
    expect(f.files).toEqual(["a.ts"]);
    expect(f.filesComplete).toBe(true);
    expect((await getPr(PR_URL, fakeGh({ filePages: dup, view: { changedFiles: 1 } }).gh)).filesComplete).toBe(false);
  });

  test("a renamed row needs its previous path, and keeps it", async () => {
    const bare = [[{ filename: "x", status: "renamed", additions: 0, deletions: 0 }]];
    expect((await getPr(PR_URL, fakeGh({ filePages: bare }).gh)).filesComplete).toBe(false);
    const f = await getPr(PR_URL, fakeGh({ filePages: [[rename(1)]] }).gh);
    expect(f.files).toContain(".github/workflows/old1.yml");
    expect(f.filesComplete).toBe(true);
  });
});

describe("finding 4: every read and the merge are pinned to github.com", () => {
  test("every gh api read carries --hostname github.com, no `gh pr` read is used, and the merge names the host", async () => {
    const fake = fakeGh();
    expect((await merge(fake, [], PR_URL + "/")).exit).toBe(0);
    const apis = fake.calls.filter((c) => c[0] === "api");
    expect(apis.length).toBeGreaterThanOrEqual(5);
    for (const c of apis) expect(c[c.indexOf("--hostname") + 1]).toBe("github.com");
    expect(fake.calls.filter((c) => c[0] === "pr").map((c) => c[1])).toEqual(["merge"]);
    expect(fake.merges[0][fake.merges[0].indexOf("--repo") + 1]).toBe("github.com/acme/app");
  });
});

describe("finding 5: --project can only tighten approve/answer", () => {
  const yaml = (defaults: string, projects = "") => `dry_run: false\ndefaults:\n${defaults}\nprojects:\n${projects || "  {}"}\n`;

  test("default off or ask is never raised by naming a lenient project (the reviewer's probe)", async () => {
    for (const mode of ["off", "ask"]) {
      const policyPath = await policyFile(yaml(`  approve_work: ${mode}`, "  lenient:\n    approve_work: auto"));
      const r = await runGate(["approve", "--thread", "t1", "--project", "lenient", "--summary", "s"], { policyPath });
      expect(r.out).toMatchObject({ allowed: false });
      expect(r.exit).toBe(2);
    }
  });

  test("a project cannot raise the shared cap", async () => {
    const policyPath = await policyFile(yaml("  auto_cap: 1", "  big:\n    auto_cap: 50"));
    const go = () => runGate(["answer", "--thread", "t1", "--project", "big", "--summary", "s"], { policyPath });
    expect([(await go()).exit, (await go()).exit]).toEqual([0, 2]);
  });

  test("a restrictive project override still tightens, and an unknown name uses the defaults", async () => {
    const policyPath = await policyFile(yaml("  approve_work: auto", "  strict:\n    approve_work: ask\n    auto_cap: 1"));
    const p = loadPolicy(policyPath);
    expect(effectiveLimits(p, "strict", "approve")).toEqual({ mode: "ask", cap: 1 });
    expect(effectiveLimits(p, "nope", "approve")).toEqual({ mode: "auto", cap: 3 });
    expect(effectiveLimits(p, "__proto__", "approve")).toEqual({ mode: "auto", cap: 3 });
    const r = await runGate(["approve", "--thread", "t1", "--project", "strict", "--summary", "s"], { policyPath });
    expect(r.out).toMatchObject({ ask: true });
  });

  test("project and defaults are compared per capability (off < ask < auto)", async () => {
    const p = loadPolicy(await policyFile(yaml("  answer_questions: ask", "  a:\n    answer_questions: off\n  b:\n    answer_questions: auto")));
    expect(effectiveLimits(p, "a", "answer").mode).toBe("off");
    expect(effectiveLimits(p, "b", "answer").mode).toBe("ask");
  });
});

describe("finding 6: unsuccessful or malformed reads fail closed", () => {
  test("a non-zero exit from a check read is an error even with passing rows (the reviewer's probe)", async () => {
    const rows = JSON.stringify([{ total_count: 1, check_runs: [{ head_sha: SHA, status: "completed", conclusion: "success" }] }]);
    const fake = fakeGh({ intercept: (a) => (a.some((x) => x.includes("/check-runs")) ? { code: 70, stdout: rows, stderr: "" } : undefined) });
    await expect(merge(fake)).rejects.toThrow();
    expect(fake.merges).toHaveLength(0);
  });

  test("a row that is not a check is an error", async () => {
    await expect(getPr(PR_URL, fakeGh({ runs: [{ name: "x" } as never] }).gh)).rejects.toThrow();
  });

  test("GraphQL pagination fields must be valid (missing hasNextPage is the reviewer's probe)", async () => {
    const pr = (reviewThreads: unknown) => ({ headRefOid: SHA, baseRefOid: "ba5e000ba5e000ba5e000ba5e000ba5e000ba5e0", baseRefName: "main", reviewThreads });
    for (const threads of [
      { nodes: [], pageInfo: {} },
      { nodes: [], pageInfo: { hasNextPage: "no" } },
      { nodes: [], pageInfo: { hasNextPage: true } },
      { nodes: [{}], pageInfo: { hasNextPage: false } },
      { nodes: [{ isResolved: "yes" }], pageInfo: { hasNextPage: false } },
      { pageInfo: { hasNextPage: false } },
      {},
    ]) {
      const fake = fakeGh({ threadsPullRequest: pr(threads) });
      await expect(getPr(PR_URL, fake.gh)).rejects.toThrow();
    }
  });
});

describe("finding 7: every failed attempt is audited with a safe label", () => {
  const secret = "SECRET-STDERR-xyz";
  const failing = (needle: (a: string[]) => boolean) =>
    fakeGh({ intercept: (a) => (needle(a) ? { code: 1, stdout: secret, stderr: secret } : undefined) });

  test("a file-list failure is audited as an error and nothing merges (the reviewer's probe)", async () => {
    const fake = failing((a) => a[0] === "api" && a.some((x) => x.includes("/compare/")));
    await expect(merge(fake)).rejects.toThrow("Could not collect pull request facts");
    expect(fake.merges).toHaveLength(0);
    const log = await readAudit();
    expect(log).toHaveLength(1);
    expect(log[0]).toMatchObject({ outcome: "error", project: "app", rule: "gate merge" });
    expect(log[0].saw).toContain("acme/app#7");
    expect(JSON.stringify(log)).not.toContain(secret);
  });

  test("failures in each read, a bad URL and a code-file read are all audited", async () => {
    const probes: ((a: string[]) => boolean)[] = [
      (a) => isMeta(a),
      (a) => a.some((x) => x.includes("/check-runs")),
      (a) => a.some((x) => x.includes("/status")),
      (a) => isThreads(a),
    ];
    for (const p of probes) await expect(merge(failing(p))).rejects.toThrow();
    await expect(merge(fakeGh(), [], "https://example.com/a/b/pull/1")).rejects.toThrow();
    await expect(merge(fakeGh(), ["--alert", "a001", "--code-file", join(ctx.dir, "missing")])).rejects.toThrow("Could not read the code file");
    const log = await readAudit();
    expect(log).toHaveLength(probes.length + 2);
    expect(log.every((e) => e.outcome === "error")).toBe(true);
    expect(log.at(-2)?.saw).toContain("unparseable");
    expect(log.at(-1)?.did).toBe("code file unreadable");
    expect(JSON.stringify(log)).not.toContain(secret);
    expect(JSON.stringify(log)).not.toContain(join(ctx.dir, "missing"));
  });

  test("a PR that moves while read and a merge that did not land are audited as errors", async () => {
    await expect(merge(fakeGh({ threadsPullRequest: { headRefOid: "e".repeat(40), baseRefOid: "x", baseRefName: "main", reviewThreads: { nodes: [], pageInfo: { hasNextPage: false } } } }))).rejects.toThrow();
    expect((await merge(fakeGh({ mergeCode: 1 }))).exit).toBe(1);
    const log = await readAudit();
    expect(log.map((e) => e.outcome)).toEqual(["error", "asked", "error"]);
    expect(log[0].did).toContain("changed while its facts were being read");
  });
});

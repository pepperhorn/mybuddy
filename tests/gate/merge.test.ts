import { describe, expect, test } from "bun:test";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createAlert } from "../../src/core/alerts";
import { readAudit } from "../../src/core/audit";
import { readState, withState } from "../../src/core/state";
import type { Alert, ProjectPolicy } from "../../src/core/types";
import { runGate } from "../../src/commands/gate";
import { decideMerge, DRY_RUN_REASON, matchesDenyPath } from "../../src/gate/merge";
import type { PrFacts } from "../../src/github/pr";
import { BASE_SHA, ctx, FAIL, fakeGh, PASS, PENDING, PR_URL, policyFile, SHA, useTempState } from "./helpers";

const pp: ProjectPolicy = {
  answer_questions: "auto", approve_work: "auto", merge: "auto", merge_max_lines: 100, merge_method: "squash",
  merge_deploys_prod: false, auto_cap: 3,
  deny_paths: [".github/workflows/**", "**/migrations/**", "**/.env*", "**/*secret*", "**/Dockerfile*", "**/docker-compose*.yml", "**/coolify*"],
};
const facts: PrFacts = {
  repo: "acme/app", number: 7, headSha: SHA, baseSha: BASE_SHA, filesComplete: true, isDraft: false, baseRef: "main", defaultBranch: "main",
  additions: 10, deletions: 5, files: ["src/a.ts"], checks: { total: 2, passed: 2, failed: 0, pending: 0 },
  unresolvedThreads: 0, state: "OPEN",
};
const alert = (over: Partial<Alert["action"]> = {}): Alert => ({
  id: "a001", threadId: "t1", project: "app", kind: "merge", fingerprint: "f", codeHash: "x", sentAt: "now", status: "open",
  action: { type: "merge", prUrl: PR_URL, headSha: SHA, ...over } as Alert["action"],
});
const auto = { paused: false, dryRun: false };
const human = (a = alert()) => ({ paused: false, dryRun: false, human: { alert: a } });

describe("decideMerge", () => {
  test("allows a clean PR in auto mode", () => {
    expect(decideMerge(facts, pp, auto)).toEqual({ allowed: true, reasons: [], mode: "auto" });
  });

  // One row per condition: [name, facts, policy, ctx, auto blocks, human blocks]
  const rows: [string, Partial<PrFacts>, Partial<ProjectPolicy>, Partial<{ paused: boolean }>, boolean, boolean][] = [
    ["merged", { state: "MERGED" }, {}, {}, true, true],
    ["closed", { state: "CLOSED" }, {}, {}, true, true],
    ["paused", {}, {}, { paused: true }, true, true],
    ["draft", { isDraft: true }, {}, {}, true, true],
    ["wrong base", { baseRef: "dev" }, {}, {}, true, true],
    ["failed check", { checks: { total: 2, passed: 1, failed: 1, pending: 0 } }, {}, {}, true, true],
    ["pending check", { checks: { total: 2, passed: 1, failed: 0, pending: 1 } }, {}, {}, true, true],
    ["merge ask", {}, { merge: "ask" }, {}, true, false],
    ["merge off", {}, { merge: "off" }, {}, true, false],
    ["deploys prod", {}, { merge_deploys_prod: true, merge: "ask" }, {}, true, false],
    ["incomplete file evidence", { filesComplete: false }, {}, {}, true, false],
    ["zero checks", { checks: { total: 0, passed: 0, failed: 0, pending: 0 } }, {}, {}, true, false],
    ["too big", { additions: 90, deletions: 11 }, {}, {}, true, false],
    ["deny path", { files: ["src/a.ts", ".github/workflows/ci.yml"] }, {}, {}, true, false],
    ["unresolved threads", { unresolvedThreads: 2 }, {}, {}, true, false],
  ];
  for (const [name, f, p, c, autoBlocks, humanBlocks] of rows) {
    test(`${name}: auto ${autoBlocks ? "refused" : "allowed"}, human ${humanBlocks ? "refused" : "allowed"}`, () => {
      const pf = { ...facts, ...f };
      const pol = { ...pp, ...p };
      expect(decideMerge(pf, pol, { ...auto, ...c }).allowed).toBe(!autoBlocks);
      expect(decideMerge(pf, pol, { ...human(), ...c }).allowed).toBe(!humanBlocks);
    });
  }

  test("exactly the limit is allowed", () => {
    expect(decideMerge({ ...facts, additions: 60, deletions: 40 }, pp, auto).allowed).toBe(true);
  });

  test("dry run blocks auto only, and is the sole reason for a clean PR", () => {
    const d = decideMerge(facts, pp, { paused: false, dryRun: true });
    expect(d).toEqual({ allowed: false, reasons: [DRY_RUN_REASON], mode: "auto" });
    expect(decideMerge(facts, pp, { paused: false, dryRun: true, human: { alert: alert() } }).allowed).toBe(true);
  });

  test("reasons list every failed condition", () => {
    const d = decideMerge(
      { ...facts, isDraft: true, additions: 500, unresolvedThreads: 1, files: [".env"] },
      pp,
      { paused: true, dryRun: true },
    );
    expect(d.reasons).toHaveLength(6);
  });

  test("human needs a merge alert for this PR and head", () => {
    expect(decideMerge({ ...facts, headSha: "def" }, pp, human()).reasons).toEqual(["head commit changed since the alert was sent"]);
    expect(decideMerge(facts, pp, human(alert({ prUrl: "https://github.com/acme/app/pull/8" }))).allowed).toBe(false);
    expect(decideMerge(facts, pp, human(alert({ prUrl: "https://github.com/other/app/pull/7" }))).allowed).toBe(false);
    expect(decideMerge(facts, pp, human({ ...alert(), action: { type: "approve" } })).allowed).toBe(false);
  });
});

describe("deny paths", () => {
  test("match dotfiles, nested paths and any case", () => {
    for (const p of [".env", "a/.env.local", "a/b/migrations/1.sql", ".github/workflows/x.yml", "src/My-Secrets.ts", "deploy/Coolify.json", "Dockerfile"]) {
      expect(matchesDenyPath(p, pp.deny_paths)).toBeDefined();
    }
    for (const p of ["src/index.ts", "src/migration.ts", ".github/CODEOWNERS"]) {
      expect(matchesDenyPath(p, pp.deny_paths)).toBeUndefined();
    }
  });
});

describe("buddy gate merge", () => {
  useTempState();

  async function mergeAlert(over: Partial<{ headSha: string }> = {}) {
    const codeFile = join(ctx.dir, "code");
    const { id, code } = await withState((s) => {
      const r = createAlert(s, {
        threadId: "t1", project: "app", kind: "merge", fingerprint: "f1",
        action: { type: "merge", prUrl: PR_URL, headSha: over.headSha ?? SHA },
      });
      return { id: r.alert.id, code: r.code };
    });
    await writeFile(codeFile, code + "\n");
    return { id, code, codeFile };
  }

  test("auto-merges a clean PR exactly once, with the pinned head", async () => {
    const fake = fakeGh();
    const r = await runGate(["merge", "--pr", PR_URL, "--project", "app"], { gh: fake.gh, policyPath: await policyFile() });
    expect(r.exit).toBe(0);
    expect(r.out).toMatchObject({ allowed: true, merged: true, mode: "auto" });
    expect(fake.merges).toEqual([["pr", "merge", "7", "--repo", "github.com/acme/app", "--squash", "--match-head-commit", SHA]]);
    const log = await readAudit();
    expect(log.map((e) => e.outcome)).toEqual(["asked", "done"]);
    expect(log[0].did).toBe("merge attempt");
    expect(log[1]).toMatchObject({ project: "app" });
    expect(log[1].did).toContain(`attempt ${log[0].id}`);
    expect([log[1].ownerProven, log[1].alertId, log[1].decision]).toEqual([undefined, undefined, undefined]);
  });

  test.each([false, true])("ph-orch auto refuses and caches the contents lookup (dry run: %j)", async (dryRun) => {
    const fake = fakeGh({ phOrch: true, defaultBranch: "release/live", view: { isDraft: true } });
    const deps = { gh: fake.gh, policyPath: await policyFile(`dry_run: ${dryRun}\n`) };
    const args = ["merge", "--pr", PR_URL, "--project", "app"];
    for (let i = 0; i < 2; i++) {
      expect(await runGate(args, deps)).toMatchObject({ exit: 2, out: {
        merged: false, phOrch: true, mode: "auto", pr: { isDraft: true, headSha: SHA },
        reasons: ["ph-orch repo: the lead merges"],
      } });
    }
    expect(fake.calls.filter((a) => a.includes("--include"))).toEqual([[
      "api", "--hostname", "github.com", "--method", "GET", "--include",
      "repos/acme/app/contents/.ph-orch.json?ref=refs%2Fheads%2Frelease%2Flive",
    ]]);
    expect(fake.merges).toEqual([]);
  });

  test.each(["403 Forbidden", "500 Internal Server Error", ""])("an uncertain config lookup (%s) refuses a clean merge", async (status) => {
    const fake = fakeGh({ intercept: (a) => a.includes("--include") ? {
      code: 1, stdout: status ? `HTTP/2.0 ${status}\r\n` : "", stderr: "diagnostic says HTTP 404",
    } : undefined });
    const r = await runGate(["merge", "--pr", PR_URL, "--project", "app"], { gh: fake.gh, policyPath: await policyFile() });
    expect(r).toMatchObject({ exit: 2, out: { merged: false, reasons: [expect.stringContaining("could not check .ph-orch.json")] } });
    expect(fake.merges).toEqual([]);
  });

  test("honours the project's merge method", async () => {
    const fake = fakeGh();
    const yaml = "dry_run: false\nprojects:\n  app:\n    repo: acme/app\n    merge_method: rebase\n";
    await runGate(["merge", "--pr", PR_URL, "--project", "app"], { gh: fake.gh, policyPath: await policyFile(yaml) });
    expect(fake.merges[0]).toContain("--rebase");
  });

  test("refuses with every reason and never calls merge", async () => {
    const fake = fakeGh({ view: { isDraft: true, additions: 500 }, runs: [FAIL] });
    const r = await runGate(["merge", "--pr", PR_URL, "--project", "app"], { gh: fake.gh, policyPath: await policyFile() });
    expect(r.exit).toBe(2);
    expect((r.out as { reasons: string[] }).reasons.length).toBeGreaterThanOrEqual(3);
    expect(fake.merges).toHaveLength(0);
    expect((await readAudit())[0]).toMatchObject({ outcome: "refused" });
  });

  test("non-ph-orch auto in dry run audits 'would' and does not merge", async () => {
    const fake = fakeGh();
    const r = await runGate(["merge", "--pr", PR_URL, "--project", "app"], { gh: fake.gh, policyPath: await policyFile("dry_run: true\n") });
    expect(r).toMatchObject({ exit: 0, out: {
      allowed: false, merged: false, dryRun: true, mode: "auto", reasons: [DRY_RUN_REASON],
    } });
    expect(fake.merges).toHaveLength(0);
    expect((await readAudit())[0]?.outcome).toBe("would");
  });

  test("a dry run that would also be refused is 'refused', not 'would'", async () => {
    const fake = fakeGh({ view: { isDraft: true } });
    const r = await runGate(["merge", "--pr", PR_URL, "--project", "app"], { gh: fake.gh, policyPath: await policyFile("dry_run: true\n") });
    expect(r.exit).toBe(2);
    expect((await readAudit())[0]?.outcome).toBe("refused");
  });

  test("pause refuses auto and human", async () => {
    await withState((s) => { s.paused = true; });
    const fake = fakeGh();
    const a = await mergeAlert();
    const r1 = await runGate(["merge", "--pr", PR_URL, "--project", "app"], { gh: fake.gh, policyPath: await policyFile() });
    const r2 = await runGate(["merge", "--pr", PR_URL, "--project", "app", "--alert", a.id, "--code-file", a.codeFile], { gh: fake.gh, policyPath: await policyFile() });
    expect([r1.exit, r2.exit]).toEqual([2, 2]);
    expect(fake.merges).toHaveLength(0);
  });

  test("a PR with zero checks is refused in auto and allowed for a verified human", async () => {
    const fake = fakeGh({ runs: [] });
    const policyPath = await policyFile();
    const r1 = await runGate(["merge", "--pr", PR_URL, "--project", "app"], { gh: fake.gh, policyPath });
    expect(r1.exit).toBe(2);
    expect(fake.merges).toHaveLength(0);

    const a = await mergeAlert();
    const r2 = await runGate(["merge", "--pr", PR_URL, "--project", "app", "--alert", a.id, "--code-file", a.codeFile], { gh: fake.gh, policyPath });
    expect(r2).toMatchObject({ exit: 0, out: { allowed: true, merged: true, mode: "human" } });
    expect(fake.merges).toHaveLength(1);
    expect((await readState()).alerts[a.id].status).toBe("resolved");
  });

  test("human overrides ask, size, deny paths, unresolved threads and dry run", async () => {
    const fake = fakeGh({ view: { additions: 900 }, filePages: [[{ filename: ".env", status: "added", additions: 1, deletions: 0 }]], threadPages: [[{ resolved: false }]] });
    const yaml = "dry_run: true\nprojects:\n  app:\n    repo: acme/app\n    merge: ask\n";
    const a = await mergeAlert();
    const r = await runGate(["merge", "--pr", PR_URL, "--project", "app", "--alert", a.id, "--code-file", a.codeFile], { gh: fake.gh, policyPath: await policyFile(yaml) });
    expect(r.exit).toBe(0);
    expect(fake.merges).toHaveLength(1);
  });

  test("human does not override failing checks, drafts, or a changed head", async () => {
    const policyPath = await policyFile();
    const a = await mergeAlert();
    const args = ["merge", "--pr", PR_URL, "--project", "app", "--alert", a.id, "--code-file", a.codeFile];
    for (const o of [{ runs: [FAIL] }, { runs: [PENDING] }, { view: { isDraft: true } }, { view: { baseRefName: "dev" } }]) {
      const fake = fakeGh(o);
      expect((await runGate(args, { gh: fake.gh, policyPath })).exit).toBe(2);
      expect(fake.merges).toHaveLength(0);
    }
    const moved = fakeGh({ view: { headRefOid: "f".repeat(40) } });
    const r = await runGate(args, { gh: moved.gh, policyPath });
    expect(r.exit).toBe(2);
    expect(JSON.stringify(r.out)).toContain("head commit changed");
    expect(moved.merges).toHaveLength(0);
    expect((await readState()).alerts[a.id].status).toBe("open");
    expect((await readAudit()).every((e) => e.ownerProven === undefined && e.alertId === undefined && e.decision === undefined)).toBe(true);
  });

  test("a wrong code is treated as no human approval", async () => {
    const fake = fakeGh({ runs: [] });
    const a = await mergeAlert();
    await writeFile(a.codeFile, "not-the-code\n");
    const r = await runGate(["merge", "--pr", PR_URL, "--project", "app", "--alert", a.id, "--code-file", a.codeFile], { gh: fake.gh, policyPath: await policyFile() });
    expect(r.exit).toBe(2);
    expect(r.out).toMatchObject({ mode: "auto", note: expect.stringContaining("not accepted") });
    expect(fake.merges).toHaveLength(0);
  });

  test("an unknown alert or a resolved alert gives no human approval", async () => {
    const fake = fakeGh({ runs: [] });
    const a = await mergeAlert();
    const unknown = await runGate(["merge", "--pr", PR_URL, "--project", "app", "--alert", "a999", "--code-file", a.codeFile], { gh: fake.gh, policyPath: await policyFile() });
    await withState((s) => { s.alerts[a.id].status = "resolved"; });
    const resolved = await runGate(["merge", "--pr", PR_URL, "--project", "app", "--alert", a.id, "--code-file", a.codeFile], { gh: fake.gh, policyPath: await policyFile() });
    expect([unknown.exit, resolved.exit]).toEqual([2, 2]);
    expect(fake.merges).toHaveLength(0);
  });

  test("the code never appears in output, audit log, or state", async () => {
    const fake = fakeGh();
    const a = await mergeAlert();
    const r = await runGate(["merge", "--pr", PR_URL, "--project", "app", "--alert", a.id, "--code-file", a.codeFile], { gh: fake.gh, policyPath: await policyFile() });
    expect(JSON.stringify(r.out)).not.toContain(a.code);
    expect(JSON.stringify(await readAudit())).not.toContain(a.code);
    expect(await readFile(join(ctx.dir, "state.json"), "utf8")).not.toContain(a.code);
  });

  test("merged and closed PRs are refused", async () => {
    const policyPath = await policyFile();
    for (const state of ["MERGED", "CLOSED"]) {
      const fake = fakeGh({ view: { state } });
      expect((await runGate(["merge", "--pr", PR_URL, "--project", "app"], { gh: fake.gh, policyPath })).exit).toBe(2);
      expect(fake.merges).toHaveLength(0);
    }
  });

  test("--project is a label and never selects the policy", async () => {
    const yaml = [
      "dry_run: false",
      "projects:",
      "  strict:", "    repo: acme/app", "    merge: ask",
      "  lenient:", "    repo: other/thing", "    merge: auto",
      "",
    ].join("\n");
    const fake = fakeGh();
    const r = await runGate(["merge", "--pr", PR_URL, "--project", "lenient"], { gh: fake.gh, policyPath: await policyFile(yaml) });
    expect(r.exit).toBe(2);
    expect(JSON.stringify(r.out)).toContain("merge policy is ask");
    expect(fake.merges).toHaveLength(0);
    expect((await readAudit())[0]?.project).toBe("lenient");
  });

  test("an unknown repo gets the defaults, and merge_deploys_prod repos are never auto-merged", async () => {
    const fake = fakeGh();
    const yaml = "dry_run: false\nprojects:\n  app:\n    repo: acme/app\n    merge_deploys_prod: true\n    merge: ask\n";
    expect((await runGate(["merge", "--pr", PR_URL, "--project", "app"], { gh: fake.gh, policyPath: await policyFile(yaml) })).exit).toBe(2);
    expect(JSON.stringify((await readAudit())[0])).toContain("deploys to production");
    const other = fakeGh({ view: { url: "https://github.com/zed/new/pull/7" } });
    expect((await runGate(["merge", "--pr", "https://github.com/zed/new/pull/7", "--project", "app"], { gh: other.gh, policyPath: await policyFile() })).exit).toBe(0);
    expect(other.merges[0]).toContain("github.com/zed/new");
  });

  test("a failed merge that did not land is reported, audited against the attempt, and not cleaned up", async () => {
    const fake = fakeGh({ mergeCode: 1 });
    const r = await runGate(["merge", "--pr", PR_URL, "--project", "app"], { gh: fake.gh, policyPath: await policyFile() });
    expect(r).toMatchObject({ exit: 1, out: { merged: false } });
    const log = await readAudit();
    expect(log.map((e) => e.outcome)).toEqual(["asked", "error"]);
    expect(log[1].did).toContain(`attempt ${log[0].id}`);
    expect(fake.merges).toHaveLength(1);
    expect(fake.deletes).toHaveLength(0);
  });

  test("bad input never reaches gh", async () => {
    const fake = fakeGh();
    const policyPath = await policyFile();
    for (const args of [
      ["merge", "--pr", "--repo=evil/x", "--project", "app"],
      ["merge", "--pr", "https://example.com/acme/app/pull/7", "--project", "app"],
      ["merge", "--pr", PR_URL],
      ["merge", "--pr", PR_URL, "--project", "app", "--alert", "a001"],
      ["merge", "--pr", PR_URL, "--project", "app", "--code-file", "/x"],
      ["merge", "--pr", PR_URL, "--pr", PR_URL, "--project", "app"],
    ]) {
      await expect(runGate(args, { gh: fake.gh, policyPath })).rejects.toThrow();
    }
    expect(fake.calls).toHaveLength(0);
  });

  test("gh pr merge is run from exactly one place in the source", async () => {
    const hits: string[] = [];
    for await (const path of new Bun.Glob("src/**/*.ts").scan({ cwd: join(import.meta.dir, "../..") })) {
      const text = await Bun.file(join(import.meta.dir, "../..", path)).text();
      if (/["']pr["']\s*,\s*["']merge["']|gh pr merge/.test(text)) hits.push(path);
    }
    expect(hits).toEqual(["src/github/pr.ts"]);
  });
});

import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { copyFile, mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { run as notify } from "../../src/commands/notify";
import { createAlert, findOpenByFingerprint, verifyAlertCode } from "../../src/core/alerts";
import { audit, readAudit } from "../../src/core/audit";
import { bumpAuto, humanSpoke } from "../../src/core/counter";
import { inQuietHours, isDryRun, loadPolicy, PolicyError, resolveProject } from "../../src/core/policy";
import { readState, withState } from "../../src/core/state";
import type { Policy } from "../../src/core/types";
import { runStateDir, stateDir } from "../setup";

let dir: string;
const entry = { saw: "new question", did: "escalated", rule: "ask", outcome: "asked" } as const;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "mybuddy-test-"));
  process.env.MYBUDDY_STATE_DIR = dir;
});

afterEach(async () => {
  process.env.MYBUDDY_STATE_DIR = runStateDir;
  await rm(dir, { recursive: true, force: true });
});

async function policyFile(contents: string): Promise<string> {
  const dir = stateDir();
  const path = join(dir, "policy.yaml");
  await writeFile(path, contents);
  return path;
}

async function cli(...args: string[]) {
  return runCli(join(import.meta.dir, "../../bin/buddy"), ...args);
}

async function runCli(entrypoint: string, ...args: string[]) {
  const dir = stateDir();
  const child = Bun.spawn([process.execPath, entrypoint, ...args], {
    cwd: dir,
    env: { ...process.env, MYBUDDY_STATE_DIR: dir },
    stdout: "pipe",
    stderr: "pipe",
  });
  const [exit, stdout, stderr] = await Promise.all([
    child.exited,
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
  ]);
  expect(stderr).toBe("");
  const { exit: jsonExit, ...out } = JSON.parse(stdout);
  expect(jsonExit).toBe(exit);
  return { exit, out };
}

describe("policy", () => {
  test("the checked-in policy and schema defaults match the plan", async () => {
    const expected: Policy = {
      dry_run: true,
      sweep_interval_minutes: 10,
      reminder_hours: 4,
      digest_times: ["09:00", "17:00"],
      ignore_projects: [],
      defaults: {
        answer_questions: "auto",
        approve_work: "auto",
        merge: "auto",
        merge_max_lines: 100,
        merge_method: "squash",
        merge_deploys_prod: false,
        deny_paths: [
          ".github/workflows/**",
          "**/migrations/**",
          "**/.env*",
          "**/*secret*",
          "**/Dockerfile*",
          "**/docker-compose*.yml",
          "**/coolify*",
        ],
        auto_cap: 3,
      },
      projects: {},
    };
    expect(loadPolicy()).toEqual(expected);
    expect(loadPolicy(await policyFile("{}"))).toEqual(expected);
  });

  test("the default policy path is independent of the working directory", async () => {
    const dir = stateDir();
    await policyFile("invalid: true");
    const policyModule = join(import.meta.dir, "../../src/core/policy.ts");
    const child = Bun.spawn(
      [process.execPath, "-e", `import { loadPolicy } from ${JSON.stringify(policyModule)}; console.log(loadPolicy().dry_run)`],
      { cwd: dir, env: { ...process.env, MYBUDDY_STATE_DIR: dir }, stdout: "pipe" },
    );
    expect(await child.exited).toBe(0);
    expect(await new Response(child.stdout).text()).toBe("true\n");
  });

  test("project and repo overrides inherit global limits and deny paths", async () => {
    const policy = loadPolicy(await policyFile(`
defaults:
  merge_max_lines: 42
projects:
  studio:
    repo: Example/Studio
    answer_questions: ask
    merge_method: rebase
    deny_paths: ["config/**"]
`));
    const studio = resolveProject(policy, { project: "studio" });
    expect(studio).toMatchObject({
      repo: "Example/Studio",
      answer_questions: "ask",
      merge_method: "rebase",
      merge_max_lines: 42,
      merge: "auto",
    });
    expect(studio.deny_paths).toEqual([...policy.defaults.deny_paths, "config/**"]);
    expect(resolveProject(policy, { repo: "example/studio" })).toEqual(studio);
    expect(resolveProject(policy, { project: "toString" })).toEqual(policy.defaults);
  });

  test("an unmatched repo uses the default merge limit for any project name", async () => {
    const policy = loadPolicy(await policyFile(`
projects:
  lax:
    repo: acme/lax
    merge_max_lines: 5000
  unbound:
    merge_max_lines: 4000
`));
    for (const project of ["lax", "unbound"]) {
      expect(resolveProject(policy, { project, repo: "acme/other" }).merge_max_lines).toBe(100);
    }
  });

  test("a matching repo applies its overrides regardless of the supplied project name", async () => {
    const policy = loadPolicy(await policyFile(`
projects:
  studio:
    repo: Acme/Studio
    merge_max_lines: 250
  lax:
    repo: acme/lax
    merge_max_lines: 5000
`));
    expect(resolveProject(policy, { project: "lax", repo: "acme/STUDIO" })).toMatchObject({
      repo: "Acme/Studio",
      merge_max_lines: 250,
    });
  });

  test("a production-deploying project must bind its repo", async () => {
    const path = await policyFile("projects:\n  live:\n    merge_deploys_prod: true\n    merge: ask\n");
    expect(() => loadPolicy(path)).toThrow(PolicyError);
    expect(() => loadPolicy(path)).toThrow("projects.live.repo");
  });

  test("projects with production deployment must override inherited or explicit auto merge", async () => {
    const productionProject = "projects:\n  live:\n    repo: acme/live\n    merge_deploys_prod: true\n";
    for (const merge of ["", "    merge: auto\n"]) {
      const path = await policyFile(productionProject + merge);
      expect(() => loadPolicy(path)).toThrow(PolicyError);
      expect(() => loadPolicy(path)).toThrow("projects.live.merge");
    }
    const path = await policyFile(productionProject + "    merge: ask\n");
    expect(resolveProject(loadPolicy(path), { repo: "acme/live" }).merge).toBe("ask");
  });

  test("invalid or unknown fields are named at their full path", async () => {
    const typo = await policyFile("projects:\n  live:\n    merge_methd: rebase\n");
    expect(() => loadPolicy(typo)).toThrow(PolicyError);
    expect(() => loadPolicy(typo)).toThrow("projects.live.merge_methd");
    const invalid = await policyFile("defaults:\n  merge_max_lines: -3\n");
    expect(() => loadPolicy(invalid)).toThrow("defaults.merge_max_lines");
    const zone = await policyFile("quiet_hours: { start: '22:00', end: '07:00', tz: No/Such_Zone }");
    expect(() => loadPolicy(zone)).toThrow("quiet_hours.tz");
  });

  test("quiet hours cross midnight in the configured time zone", async () => {
    const policy = loadPolicy(await policyFile(
      "quiet_hours: { start: '22:00', end: '07:00', tz: Australia/Sydney }",
    ));
    const quiet = (instant: string) => inQuietHours(policy, new Date(instant));
    expect(quiet("2026-11-22T10:59:00Z")).toBe(false);
    expect(quiet("2026-11-22T11:00:00Z")).toBe(true);
    expect(quiet("2026-11-22T14:00:00Z")).toBe(true);
    expect(quiet("2026-11-22T19:59:00Z")).toBe(true);
    expect(quiet("2026-11-22T20:00:00Z")).toBe(false);
  });

  test("quiet hours in the same day and an explicit false dry-run override work", async () => {
    const policy = loadPolicy(await policyFile("quiet_hours: { start: '09:00', end: '17:00', tz: UTC }"));
    expect(inQuietHours(policy, new Date("2026-11-22T12:00:00Z"))).toBe(true);
    expect(inQuietHours(policy, new Date("2026-11-22T17:00:00Z"))).toBe(false);
    expect(inQuietHours(loadPolicy(), new Date())).toBe(false);
    expect(isDryRun(policy, await readState())).toBe(true);
    expect(isDryRun(policy, { ...await readState(), dryRunOverride: false })).toBe(false);
  });
});

describe("state and audit", () => {
  test("20 separate state writers lose no update and append intact audit lines", async () => {
    const dir = stateDir();
    const workerCode = `
      import { withState } from "./src/core/state";
      import { audit } from "./src/core/audit";
      await withState(async (s) => {
        const next = (s.threads.test?.autoCount ?? 0) + 1;
        await Bun.sleep(10);
        s.threads.test = {lastPosition: 0, autoCount: next};
      });
      await audit(${JSON.stringify(entry)});
    `;
    const workers = Array.from({ length: 20 }, () => Bun.spawn(
      [process.execPath, "-e", workerCode],
      {
        cwd: join(import.meta.dir, "../.."),
        env: { ...process.env, MYBUDDY_STATE_DIR: dir },
        stderr: "pipe",
      },
    ));
    const results = await Promise.all(workers.map(async (worker) => ({
      exit: await worker.exited,
      stderr: await new Response(worker.stderr).text(),
    })));
    expect(results).toEqual(Array(20).fill({ exit: 0, stderr: "" }));
    expect((await readState()).threads.test?.autoCount).toBe(20);
    const entries = await readAudit();
    expect(entries).toHaveLength(20);
    expect(new Set(entries.map(({ id }) => id)).size).toBe(20);
    expect(entries.every(({ outcome }) => outcome === "asked")).toBe(true);
    expect((await readFile(join(dir, "audit.jsonl"), "utf8")).trimEnd().split("\n")).toHaveLength(20);
  }, 15000);

  test("corrupt JSON or data fail closed and preserve the state file", async () => {
    const dir = stateDir();
    const path = join(dir, "state.json");
    for (const contents of [
      "{broken",
      "{}",
      '{"paused":false,"threads":{"a":{"lastPosition":-1,"autoCount":2}},"alerts":{},"heldAlerts":[],"recentUrgentTexts":null}',
      '{"paused":false,"threads":{"__proto__":{"lastPosition":"0","autoCount":2}},"alerts":{},"heldAlerts":[]}',
    ]) {
      await writeFile(path, contents);
      await expect(readState()).rejects.toThrow("state.json");
      let called = false;
      await expect(withState(() => { called = true; })).rejects.toThrow("state.json");
      expect(called).toBe(false);
      expect(await readFile(path, "utf8")).toBe(contents);
    }
  });

  const urgentEntry = { hash: "a".repeat(64), sentAt: "2026-11-25T00:00:00Z", suppressed: 2 };
  test.each([
    ["missing", undefined],
    ["wrong type", { text: "Urgent: fixture" }],
    ["malformed entry", [urgentEntry, { ...urgentEntry, text: "Urgent: fixture" }]],
    ["too many entries", Array(21).fill(urgentEntry)],
  ] as const)("loads and rewrites state with an urgent cache that is %s", async (_label, cache) => {
    const dir = stateDir();
    const path = join(dir, "state.json");
    const state = await withState((s) => {
      s.paused = true;
      s.dryRunOverride = false;
      s.threads.test = { autoCount: 2, lastPosition: 3, reconciledPosition: 3 };
      const { alert } = createAlert(s, {
        threadId: "test", project: "demo", kind: "approval", action: { type: "approve" }, fingerprint: "fixture",
      });
      s.heldAlerts.push(alert.id);
      return s;
    });
    const raw = JSON.stringify({ ...state, recentUrgentTexts: cache });
    await writeFile(path, raw);
    expect(await readState()).toEqual(state);
    expect(await readFile(path, "utf8")).toBe(raw);
    await withState(() => {});
    expect(JSON.parse(await readFile(path, "utf8"))).toEqual(state);
    expect(await readAudit()).toEqual([]);
  });

  test("a failed transaction does not publish state and releases the lock", async () => {
    await expect(withState((s) => {
      s.paused = true;
      throw new Error("failed update");
    })).rejects.toThrow("failed update");
    expect((await readState()).paused).toBe(false);
    await withState((s) => { s.paused = true; });
    expect((await readState()).paused).toBe(true);
  });

  test("a killed writer releases the lock without publishing the update", async () => {
    const dir = stateDir();
    const workerCode = `
      import { withState } from "./src/core/state";
      await withState(async (s) => {
        s.paused = true;
        console.log("locked");
        await Bun.sleep(60000);
      });
    `;
    const worker = Bun.spawn([process.execPath, "-e", workerCode], {
      cwd: join(import.meta.dir, "../.."),
      env: { ...process.env, MYBUDDY_STATE_DIR: dir },
      stdout: "pipe",
    });
    try {
      const reader = worker.stdout.getReader();
      expect(new TextDecoder().decode((await reader.read()).value)).toBe("locked\n");
      reader.releaseLock();
    } finally {
      worker.kill("SIGKILL");
      await worker.exited;
    }
    await withState((s) => {
      expect(s.paused).toBe(false);
      s.dryRunOverride = false;
    });
    expect((await readState()).dryRunOverride).toBe(false);
  });

  test("audit assigns an id and timestamp and escapes newlines in a single append", async () => {
    const dir = stateDir();
    expect(await readAudit()).toEqual([]);
    const recorded = await audit({ ...entry, saw: "new\nquestion", threadId: "test", project: "studio" });
    expect(recorded.id).toBeTruthy();
    expect(Number.isNaN(Date.parse(recorded.at))).toBe(false);
    expect(await readAudit()).toEqual([recorded]);
    expect((await readFile(join(dir, "audit.jsonl"), "utf8")).split("\n")).toHaveLength(2);
  });

  test("a truncated audit line is reported and preserved", async () => {
    const dir = stateDir();
    const path = join(dir, "audit.jsonl");
    await writeFile(path, '{"id":');
    await expect(readAudit()).rejects.toThrow("Incomplete last line in audit.jsonl");
    await expect(audit(entry)).rejects.toThrow("Incomplete last line in audit.jsonl");
    expect(await readFile(path, "utf8")).toBe('{"id":');
  });
});

describe("alerts and counter", () => {
  test("random codes have at least 16 bytes and only hashes persist", async () => {
    const dir = stateDir();
    const fields = {
      threadId: "test", project: "studio", kind: "merge",
      action: { type: "merge", prUrl: "https://github.com/example/studio/pull/1", headSha: "abc" },
      fingerprint: "ready",
    } as const;
    const unexpected = { ...fields, code: "fixture-extra-code" };
    const [first, second] = await withState((s) => [
      createAlert(s, unexpected), createAlert(s, { ...fields, fingerprint: "other" }),
    ]);
    if (!first || !second) throw new Error("Expected two alerts");
    expect(first.alert.id).toMatch(/^a[0-9a-z]{3}$/);
    expect(second.alert.id).not.toBe(first.alert.id);
    expect(first.code).not.toBe(second.code);
    expect(Buffer.from(first.code, "hex").byteLength).toBeGreaterThanOrEqual(16);
    expect(first.alert.codeHash).toBe(createHash("sha256").update(first.code).digest("hex"));
    const persisted = await readFile(join(dir, "state.json"), "utf8");
    expect(persisted).not.toContain(first.code);
    expect(persisted).not.toContain(unexpected.code);
    const state = await readState();
    expect(findOpenByFingerprint(state, "ready")).toEqual(first.alert);
    expect(verifyAlertCode(state, first.alert.id, first.code)).toBe(true);
    expect(verifyAlertCode(state, first.alert.id, second.code)).toBe(false);
    expect(verifyAlertCode(state, "missing", first.code)).toBe(false);
    state.alerts[first.alert.id]!.status = "resolved";
    expect(findOpenByFingerprint(state, "ready")).toBeUndefined();
    expect(verifyAlertCode(state, first.alert.id, first.code)).toBe(false);
  });

  test("the fourth auto action is refused and a human resets only that thread", async () => {
    const state = await readState();
    for (const count of [1, 2, 3]) expect(bumpAuto(state, "test", 3)).toEqual({ allowed: true, count });
    expect(bumpAuto(state, "test", 3)).toEqual({ allowed: false, count: 3 });
    expect(bumpAuto(state, "other", 3)).toEqual({ allowed: true, count: 1 });
    const at = new Date().toISOString();
    state.threads.test!.lastPosition = 17;
    humanSpoke(state, "test", at);
    expect(state.threads.test).toEqual({ lastPosition: 17, autoCount: 0, lastHumanAt: at });
    expect(bumpAuto(state, "test", 3)).toEqual({ allowed: true, count: 1 });
    expect(state.threads.other?.autoCount).toBe(1);
  });

  test("thread map lookups do not resolve inherited keys", async () => {
    await withState((s) => {
      expect(bumpAuto(s, "__proto__", 3)).toEqual({ allowed: true, count: 1 });
    });
    const state = await readState();
    expect(Object.hasOwn(state.threads, "__proto__")).toBe(true);
    expect(state.threads.__proto__.autoCount).toBe(1);
    expect(state.threads["constructor"]).toBeUndefined();
  });
});

describe("CLI", () => {
  test.each(["none", "6"])("latest position %s is inconsistent with a saved checkpoint at 7", async (latest) => {
    const dir = stateDir();
    await withState((s) => { s.threads.test = { lastPosition: 7, reconciledPosition: 8, autoCount: 0 }; });
    const path = join(dir, "state.json");
    const before = await readFile(path, "utf8");
    expect(await cli("state", "check-position", "test", latest)).toEqual({
      exit: 0, out: { status: "inconsistent", lastPosition: 7, reconciledPosition: 8 },
    });
    expect(await readFile(path, "utf8")).toBe(before);
  });

  test.each([
    { reconciledPosition: 5, lastPosition: null, latest: 3 },
    { reconciledPosition: 9, lastPosition: 4, latest: 6 },
  ])("latest $latest below reconciled $reconciledPosition is inconsistent", async ({
    reconciledPosition, lastPosition, latest,
  }) => {
    const dir = stateDir();
    expect((await cli("reconcile", "--thread", "test", "--markers", "", "--position", String(reconciledPosition))).exit).toBe(0);
    if (lastPosition !== null) expect((await cli("state", "set-position", "test", String(lastPosition))).exit).toBe(0);
    const path = join(dir, "state.json");
    const before = await readFile(path, "utf8");
    expect(await cli("state", "check-position", "test", String(latest))).toEqual({
      exit: 0, out: { status: "inconsistent", lastPosition, reconciledPosition },
    });
    expect(await readFile(path, "utf8")).toBe(before);
  });

  test("a changing inconsistent position sends one attention alert and one reminder", async () => {
    const positions = { lastPosition: 7, reconciledPosition: 8 };
    await withState((s) => { s.threads.test = { ...positions, autoCount: 0 }; });
    const alertArgs = [
      "--thread", "test", "--project", "studio", "--title", "Fixture thread",
      "--kind", "attention", "--ask", "The thread's position is inconsistent.",
      "--recommend", "Inspect the thread's activity and saved checkpoint.",
      "--fingerprint", "position-inconsistent",
    ];
    const messages: string[] = [];
    const deps = {
      policy: loadPolicy(await policyFile("{}")),
      now: new Date("2026-11-24T12:00:00Z"),
      send: async (message: string) => {
        messages.push(message);
        return { messageId: 1 };
      },
    };
    for (const [latest, hours, sent, deduped] of [
      ["none", 0, true, false],
      ["5", 1, false, true],
      ["6", 5, true, true],
      ["7", 10, false, true],
    ] as const) {
      expect(await cli("state", "check-position", "test", latest)).toEqual({
        exit: 0, out: { status: "inconsistent", ...positions },
      });
      const now = new Date(deps.now.getTime() + hours * 3_600_000);
      expect(await notify(alertArgs, { ...deps, now })).toMatchObject({ exit: 0, out: { sent, deduped } });
    }
    expect(messages).toHaveLength(2);
    expect(messages[0]).toContain("The thread's position is inconsistent.");
    expect(messages[1]).toContain("Reminder for");
    expect((await readState()).threads.test).toEqual({ ...positions, autoCount: 0 });
  });

  test("the reconciled position is changed until the disposition catches up", async () => {
    await withState((s) => { s.threads.test = { lastPosition: 7, reconciledPosition: 8, autoCount: 0 }; });
    expect(await cli("state", "check-position", "test", "8")).toEqual({
      exit: 0, out: { status: "changed", lastPosition: 7, reconciledPosition: 8 },
    });
    expect((await cli("state", "set-position", "test", "8")).exit).toBe(0);
    expect(await cli("state", "check-position", "test", "8")).toEqual({
      exit: 0, out: { status: "unchanged", lastPosition: 8, reconciledPosition: 8 },
    });
  });

  test("missing activity is empty only when the thread has no saved row", async () => {
    const dir = stateDir();
    const check = () => cli("state", "check-position", "test", "none");
    const positions = { lastPosition: null, reconciledPosition: null };
    const path = Bun.file(join(dir, "state.json"));
    expect(await check()).toEqual({ exit: 0, out: { status: "empty", ...positions } });
    expect(await path.exists()).toBe(false);
    await withState((s) => { bumpAuto(s, "test", 3); });
    const before = await path.text();
    expect(await check()).toEqual({ exit: 0, out: { status: "inconsistent", ...positions } });
    expect(await path.text()).toBe(before);
  });

  test("a brand-new thread is uncheckpointed even if an auto counter was created", async () => {
    const check = (latest: string) => cli("state", "check-position", "test", latest);
    const uncheckpointed = { exit: 0, out: { status: "new", lastPosition: null, reconciledPosition: null } };
    expect(await check("0")).toEqual(uncheckpointed);
    expect(Object.keys((await readState()).threads)).toEqual([]);
    await withState((s) => { bumpAuto(s, "test", 3); });
    expect((await readState()).threads.test).toEqual({ autoCount: 1 });
    expect(await check("0")).toEqual(uncheckpointed);
    expect((await cli("state", "set-position", "test", "0")).exit).toBe(2);
  });

  test("legacy zero without reconciliation is read as no checkpoint", async () => {
    const dir = stateDir();
    const path = join(dir, "state.json");
    const legacy = '{"paused":false,"threads":{"test":{"lastPosition":0,"autoCount":2}},"alerts":{},"heldAlerts":[]}';
    await writeFile(path, legacy);
    expect((await cli("state", "status")).out.threads.test).toEqual({ autoCount: 2 });
    expect(await cli("state", "check-position", "test", "0")).toEqual({
      exit: 0, out: { status: "new", lastPosition: null, reconciledPosition: null },
    });
    expect(await readFile(path, "utf8")).toBe(legacy);

    expect((await cli("reconcile", "--thread", "test", "--markers", "", "--position", "0")).exit).toBe(0);
    expect(await cli("state", "check-position", "test", "0")).toEqual({
      exit: 0, out: { status: "new", lastPosition: null, reconciledPosition: 0 },
    });
    expect((await cli("state", "set-position", "test", "0")).exit).toBe(0);
    expect(await cli("state", "check-position", "test", "0")).toEqual({
      exit: 0, out: { status: "unchanged", lastPosition: 0, reconciledPosition: 0 },
    });
  });

  test("state commands persist state across invocations from another directory", async () => {
    const status = async () => (await cli("state", "status")).out;
    expect((await status()).paused).toBe(false);
    expect((await cli("state", "pause")).exit).toBe(0);
    expect((await cli("state", "dryrun", "on")).exit).toBe(0);
    expect((await cli("reconcile", "--thread", "test", "--markers", "", "--position", "12")).exit).toBe(0);
    expect((await cli("state", "set-position", "test", "12")).exit).toBe(0);
    await withState((s) => { bumpAuto(s, "test", 3); });
    expect(await status()).toMatchObject({
      paused: true, dryRunOverride: true,
      threads: { test: { lastPosition: 12, autoCount: 1 } },
    });
  });

  test("the state CLI cannot loosen safeguards or reset a cap", async () => {
    await withState((s) => { s.paused = true; s.dryRunOverride = true; bumpAuto(s, "test", 3); });
    const before = await readState();
    for (const action of [["resume"], ["dryrun", "off"], ["human-spoke", "test"]]) {
      expect((await cli("state", ...action)).exit).toBe(1);
    }
    expect(await readState()).toEqual(before);
  });

  test("log accepts all named options and appends one decision", async () => {
    const result = await cli(
      "log", "--thread", "test", "--project", "studio", "--saw", "needs review",
      "--did", "held", "--rule", "ask", "--outcome", "asked",
    );
    expect(result.exit).toBe(0);
    expect(result.out).toMatchObject({
      threadId: "test", project: "studio", saw: "needs review", did: "held", rule: "ask", outcome: "asked",
    });
    expect(await readAudit()).toEqual([result.out]);
  });

  test("returned errors keep command details and commands cannot supply the reserved field", async () => {
    const dir = stateDir();
    const entrypoint = join(dir, "buddy.ts");
    await copyFile(join(import.meta.dir, "../../src/cli.ts"), join(dir, "cli.ts"));
    await writeFile(entrypoint, 'import { main } from "./cli"; await main(process.argv.slice(2));');
    await mkdir(join(dir, "commands"));
    await writeFile(join(dir, "commands", "fixture.ts"), `
      export async function run([mode]: string[]) {
        if (mode === "collision") return { exit: 0, out: { exit: 2 } };
        return { exit: 1, out: { reason: "fixture failure" } };
      }
    `);
    expect(await runCli(entrypoint, "fixture", "error")).toEqual({
      exit: 1, out: { reason: "fixture failure" },
    });
    expect(await runCli(entrypoint, "fixture", "collision")).toEqual({
      exit: 1, out: { error: "Command output uses reserved field: exit" },
    });
  });

  test("unknown commands, extra args and invalid values produce one JSON error", async () => {
    for (const args of [
      ["missing"], ["../core/state"], ["state", "pause", "extra"],
      ["state", "set-position", "test", "1e3"], ["state", "dryrun", "bad"],
      ["state", "check-position", "test"], ["state", "check-position", "test", "none", "extra"],
      ["state", "check-position", "test", "-1"], ["state", "check-position", "test", "9007199254740992"],
      ["log", "--saw", "needs review", "--did", "held", "--rule", "ask", "--outcome", "invalid"],
    ]) {
      expect(await cli(...args)).toEqual({ exit: 1, out: { error: expect.any(String) } });
    }
    expect(await readAudit()).toEqual([]);
    expect((await readState()).paused).toBe(false);
  });
});

if (process.env.MYBUDDY_ISOLATION_PROBE) {
  const loaded = process.env.MYBUDDY_STATE_DIR, release = Promise.withResolvers<void>();
  let first: string, late: Promise<unknown>;
  test("isolation probe: queue late work", () => {
    expect(loaded).toBe(runStateDir);
    first = stateDir();
    expect(first).not.toBe(runStateDir);
    late = release.promise.then(() => withState(s => { s.paused = true; }));
  });
  test("isolation probe: resume in a different fixture", async () => {
    expect(stateDir()).not.toBe(first);
    release.resolve();
    await late;
    expect((await readState()).paused).toBe(false);
    expect((await Bun.file(join(runStateDir, "state.json")).json()).paused).toBe(true);
  });
} else test("single-file run isolates a late write without an inherited state path", async () => {
  const HOME = stateDir();
  const child = Bun.spawnSync([process.execPath, "--no-env-file", "test", import.meta.path, "-t", "^isolation probe:"],
    { env: { HOME, TMPDIR: HOME, MYBUDDY_ISOLATION_PROBE: "1" }, stderr: "pipe", timeout: 15_000 });
  expect(child.stderr.toString()).toContain("2 pass");
  expect(child.exitCode).toBe(0);
  await expect(stat(join(HOME, ".local/state/mybuddy"))).rejects.toMatchObject({ code: "ENOENT" });
});

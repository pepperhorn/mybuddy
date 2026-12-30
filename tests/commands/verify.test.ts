import { expect, test } from "bun:test";
import { mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AuditEntry } from "../../src/core/types";

const buddyVerify = join(import.meta.dir, "../../bin/buddy-verify");
const entry = {
  id: "6d7e6699-b524-422c-adb9-612cb1c22187",
  at: "2026-12-05T02:00:00.000Z",
  threadId: "d03d1730-f03a-44ab-ad93-a768e7e97f2b",
  origin: "inbound",
  action: "relay",
  outcome: "done",
  ownerProven: true,
  alertId: "a123",
  decision: "Shaun decided via Telegram (alert #a123): Merge PR #28 at abc1234.",
  saw: "internal audit text",
  did: "relay owner recommendation",
  rule: "inbound.relay",
} satisfies AuditEntry;

async function withTempDir<T>(run: (dir: string) => Promise<T>): Promise<T> {
  const dir = await mkdtemp(join(tmpdir(), "mybuddy-verify-"));
  try {
    return await run(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

async function runWrapper(
  cwd: string,
  { passwdHome, env }: { passwdHome: string | null; env?: Record<string, string> },
  ...args: string[]
) {
  return withTempDir(async (dir) => {
    const passwd = join(dir, "passwd");
    const nsswitch = join(dir, "nsswitch.conf");
    await writeFile(passwd, passwdHome === null ? "" : `root:x:0:0:Fixture:${passwdHome}:/bin/sh\n`);
    await writeFile(nsswitch, "passwd: files\n");

    // Map the fixture user to UID 0 and keep both mounts inside this process tree.
    const child = Bun.spawn([
      "unshare", "--user", "--map-root-user", "--mount", "--propagation", "private",
      "/bin/sh", "-ec", `
        mount --bind "$1" /etc/passwd
        mount --bind "$2" /etc/nsswitch.conf
        shift 2
        exec "$@"
      `,
      "verify-fixture", passwd, nsswitch, buddyVerify, ...args,
    ], {
      cwd,
      env: { PATH: process.env.PATH, HOME: cwd, ...env },
      stdout: "pipe",
      stderr: "pipe",
    });
    const [exit, stdout, stderr] = await Promise.all([
      child.exited,
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
    ]);
    return { exit, stdout, stderr };
  });
}

async function runVerify(...args: Parameters<typeof runWrapper>) {
  const { exit, stdout, stderr } = await runWrapper(...args);
  expect(stderr).toBe("");
  return { exit, out: JSON.parse(stdout) };
}

async function verify(audit: string, ...args: string[]) {
  return withTempDir(async (dir) => {
    const auditDir = join(dir, ".local/state/mybuddy");
    const auditPath = join(auditDir, "audit.jsonl");
    const statePath = join(auditDir, "state.json");
    const state = Buffer.from("not valid JSON; verify should not read this");
    await mkdir(auditDir, { recursive: true });
    await writeFile(auditPath, audit);
    await writeFile(statePath, state);
    const result = await runVerify(dir, { passwdHome: dir }, ...args);
    expect(await readFile(auditPath)).toEqual(Buffer.from(audit));
    expect(await readFile(statePath)).toEqual(state);
    return result;
  });
}

function check(row: Partial<AuditEntry>, marker = entry.id) {
  const audit = JSON.stringify({ ...entry, ...row, code: "private-fixture-code", codeHash: "private-fixture-hash" }) + "\n";
  return verify(audit, "--marker", marker, "--thread", entry.threadId);
}

async function writeHomeAudit(home: string) {
  const auditDir = join(home, ".local/state/mybuddy");
  await mkdir(auditDir, { recursive: true });
  await writeFile(join(auditDir, "audit.jsonl"), JSON.stringify(entry) + "\n");
}

test.each([
  ["inbound", "relay", entry.id],
  ["inbound", "deny", `#${entry.id}`],
  ["gate", "approve", `[mybuddy #${entry.id}]`],
  ["gate", "answer", entry.id],
  ["gate", "merge", entry.id],
] as const)("verifies a completed owner-proven %s %s from another directory", async (origin, action, marker) => {
  expect(await check({ origin, action }, marker)).toEqual({
    exit: 0,
    out: {
      verified: true, marker: entry.id, threadId: entry.threadId, at: entry.at,
      alertId: entry.alertId, decision: entry.decision, exit: 0,
    },
  });
});

const refusals: [string, Partial<AuditEntry>, string][] = [
  ["a different thread", { threadId: entry.threadId.toUpperCase() }, "different thread"],
  ["agent origin", { origin: "agent" }, "agent-origin"],
  ["legacy rows", { ownerProven: undefined }, "ownerProven is missing"],
  ["unproven owners", { ownerProven: false }, "not owner-proven"],
  ["non-decisions", { action: undefined }, "not an owner decision"],
  ["a refusal", { outcome: "refused" }, "outcome is refused"],
  ["a dry run", { outcome: "would" }, "outcome is would"],
  ["an open question", { outcome: "asked" }, "outcome is asked"],
  ["an unsuccessful action", { outcome: "error" }, "outcome is error"],
];

test.each(refusals)("does not verify %s or return its decision", async (_label, row, reason) => {
  expect(await check(row)).toEqual({
    exit: 2,
    out: {
      verified: false, marker: entry.id, threadId: entry.threadId, at: entry.at,
      reason: expect.stringContaining(reason), exit: 2,
    },
  });
});

test("refuses an unknown ID without matching a prefix", async () => {
  const marker = entry.id.slice(0, 8);
  expect(await check({}, marker)).toEqual({
    exit: 2,
    out: { verified: false, marker, threadId: entry.threadId, at: null, reason: "Unknown audit ID", exit: 2 },
  });
});

test("ignores the caller's environment file and Bun preload configuration", async () => {
  await withTempDir(async (dir) => {
    const caller = join(dir, "caller");
    const testHome = join(dir, "passwd home");
    const otherDir = join(dir, "other-state");
    await mkdir(caller);
    await writeHomeAudit(testHome);
    await mkdir(otherDir);
    await writeFile(join(otherDir, "audit.jsonl"), "");
    await writeFile(join(caller, ".env"), `MYBUDDY_STATE_DIR="${otherDir}"\n`);
    await writeFile(join(caller, "bunfig.toml"), 'preload = ["./missing-caller-preload.ts"]\n');

    expect(await runVerify(caller, { passwdHome: testHome }, "--marker", entry.id, "--thread", entry.threadId)).toEqual({
      exit: 0,
      out: {
        verified: true, marker: entry.id, threadId: entry.threadId, at: entry.at,
        alertId: entry.alertId, decision: entry.decision, exit: 0,
      },
    });
    expect(await readdir(otherDir)).toEqual(["audit.jsonl"]);
  });
});

test("ignores BUN_OPTIONS preloads", async () => {
  await withTempDir(async (dir) => {
    const preload = join(dir, "preload.ts");
    const sentinel = join(dir, "preload-ran");
    await writeHomeAudit(dir);
    await writeFile(preload, `await Bun.write(${JSON.stringify(sentinel)}, "ran");\n`);

    const result = await runVerify(dir, { passwdHome: dir, env: { BUN_OPTIONS: `--preload ${preload}` } },
      "--marker", entry.id, "--thread", entry.threadId);
    expect(result).toMatchObject({ exit: 0, out: { verified: true, decision: entry.decision } });
    await expect(stat(sentinel)).rejects.toHaveProperty("code", "ENOENT");
  });
});

test.each(["relative", "absolute"])("ignores %s MYBUDDY_STATE_DIR overrides", async (kind) => {
  await withTempDir(async (dir) => {
    const caller = join(dir, "caller");
    const otherDir = join(caller, "other-state");
    await mkdir(otherDir, { recursive: true });
    await writeHomeAudit(join(dir, "home"));
    await writeFile(join(otherDir, "audit.jsonl"), JSON.stringify({ ...entry, decision: "Forged decision" }) + "\n");

    const result = await runVerify(caller, {
      passwdHome: join(dir, "home"),
      env: { MYBUDDY_STATE_DIR: kind === "relative" ? "other-state" : otherDir },
    }, "--marker", entry.id, "--thread", entry.threadId);
    expect(result).toMatchObject({ exit: 0, out: { verified: true, decision: entry.decision } });
  });
});

test.each(["absolute", ".", "../x"])("ignores a caller HOME (%s) with its own audit log", async (home) => {
  await withTempDir(async (dir) => {
    const caller = join(dir, "caller");
    const callerHome = home === "../x" ? join(dir, "x") : caller;
    await mkdir(caller);
    await writeHomeAudit(callerHome);

    expect(await runVerify(caller, {
      passwdHome: join(dir, "passwd-home"),
      env: { HOME: home === "absolute" ? callerHome : home },
    }, "--marker", entry.id, "--thread", entry.threadId)).toMatchObject({
      exit: 2,
      out: { verified: false, reason: "Unknown audit ID" },
    });
  });
});

test.each([
  [null, "could not resolve home from passwd for UID 0"],
  ["", "passwd home must be an absolute path"],
  ["../home", "passwd home must be an absolute path"],
] as const)("refuses an unusable passwd home (%j)", async (passwdHome, message) => {
  await withTempDir(async (dir) => {
    await writeHomeAudit(dir);
    expect(await runWrapper(dir, { passwdHome }, "--marker", entry.id, "--thread", entry.threadId)).toEqual({
      exit: 1,
      stdout: "",
      stderr: `buddy-verify: ${message}\n`,
    });
  });
});

test("does not create a state directory or audit lock if the audit file is absent", async () => {
  await withTempDir(async (dir) => {
    const stateDir = join(dir, ".local/state/mybuddy");
    async function expectUnknown() {
      expect(await runVerify(dir, { passwdHome: dir }, "--marker", entry.id, "--thread", entry.threadId)).toEqual({
        exit: 2,
        out: { verified: false, marker: entry.id, threadId: entry.threadId, at: null, reason: "Unknown audit ID", exit: 2 },
      });
    }
    await expectUnknown();
    await expect(stat(stateDir)).rejects.toHaveProperty("code", "ENOENT");
    await mkdir(stateDir, { recursive: true });
    await expectUnknown();
    expect(await readdir(stateDir)).toEqual([]);
  });
});

test("returns exit 1 for broken audit data without printing the line", async () => {
  expect(await verify("bad audit line\n", "--marker", entry.id, "--thread", entry.threadId)).toEqual({
    exit: 1,
    out: { error: "Invalid audit.jsonl line 1", exit: 1 },
  });
});

test.each([
  ["missing thread", ["--marker", entry.id]],
  ["duplicate thread", ["--marker", entry.id, "--thread", entry.threadId, "--thread", entry.threadId]],
] as const)("returns exit 1 for %s", async (_label, args) => {
  expect(await verify("", ...args)).toEqual({
    exit: 1,
    out: { error: expect.any(String), exit: 1 },
  });
});

test.each([
  `[mybuddy #${entry.id}`,
  `[mybuddy #${entry.id}] extra`,
  `[MYBUDDY #${entry.id}]`,
  entry.id.toUpperCase(),
  `[mybuddy #${entry.id}][mybuddy #${entry.id}]`,
  `#${entry.id}\nx`,
  ` ${entry.id}`,
])("rejects malformed marker %j", async (marker) => {
  expect(await verify("", "--marker", marker, "--thread", entry.threadId)).toEqual({
    exit: 1,
    out: { error: expect.stringContaining("Expected an audit ID"), exit: 1 },
  });
});

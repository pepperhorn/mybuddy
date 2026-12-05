import { expect, test } from "bun:test";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AuditEntry } from "../../src/core/types";

const buddy = join(import.meta.dir, "../../bin/buddy");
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

async function verify(audit: string, ...args: string[]) {
  const dir = await mkdtemp(join(tmpdir(), "mybuddy-verify-"));
  try {
    const auditPath = join(dir, "audit.jsonl");
    const statePath = join(dir, "state.json");
    const state = Buffer.from("not valid JSON; verify should not read this");
    await writeFile(auditPath, audit);
    await writeFile(statePath, state);
    const child = Bun.spawn([buddy, "verify", ...args], {
      cwd: dir,
      env: { PATH: process.env.PATH, MYBUDDY_STATE_DIR: dir },
      stdout: "pipe",
      stderr: "pipe",
    });
    const [exit, stdout, stderr] = await Promise.all([
      child.exited,
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
    ]);
    expect(stderr).toBe("");
    expect(await readFile(auditPath)).toEqual(Buffer.from(audit));
    expect(await readFile(statePath)).toEqual(state);
    return { exit, out: JSON.parse(stdout) };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

function check(row: Partial<AuditEntry>, marker = entry.id) {
  const audit = JSON.stringify({ ...entry, ...row, code: "private-fixture-code", codeHash: "private-fixture-hash" }) + "\n";
  return verify(audit, "--marker", marker, "--thread", entry.threadId);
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

test("returns exit 1 for broken audit data without printing the line", async () => {
  expect(await verify("bad audit line\n", "--marker", entry.id, "--thread", entry.threadId)).toEqual({
    exit: 1,
    out: { error: "Invalid audit.jsonl line 1", exit: 1 },
  });
});

test.each([
  ["missing thread", ["--marker", entry.id]],
  ["malformed marker", ["--marker", `[mybuddy #${entry.id}`, "--thread", entry.threadId]],
  ["duplicate thread", ["--marker", entry.id, "--thread", entry.threadId, "--thread", entry.threadId]],
] as const)("returns exit 1 for %s", async (_label, args) => {
  expect(await verify("", ...args)).toEqual({
    exit: 1,
    out: { error: expect.any(String), exit: 1 },
  });
});

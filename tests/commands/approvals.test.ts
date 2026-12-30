import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Alert, AuditEntry } from "../../src/core/types";

let fixture: string;
let stateDir: string;
let home: string;

beforeEach(async () => {
  fixture = await mkdtemp(join(tmpdir(), "mybuddy-approvals-"));
  stateDir = join(fixture, "state");
  home = join(fixture, "home");
  await Promise.all([mkdir(stateDir), mkdir(home)]);
});

afterEach(async () => {
  await rm(fixture, { recursive: true, force: true });
});

function approvals(...args: string[]) {
  const result = Bun.spawnSync(["bun", "--no-env-file", "bin/buddy", "approvals", ...args], {
    env: { ...process.env, HOME: home, MYBUDDY_STATE_DIR: stateDir, TZ: "Etc/GMT-10" },
  });
  return { exit: result.exitCode, out: JSON.parse(result.stdout.toString()) };
}

test("counts each qualifying policy head and owner alert on its first local day", async () => {
  // In UTC+10, 14:00 UTC begins the next local day. Use a past boundary to
  // keep both days complete even if the test happens to run at midnight.
  const dayMs = 86_400_000;
  const boundary = Math.floor((Date.now() + 10 * 3_600_000) / dayMs) * dayMs - 10 * 3_600_000 - dayMs;
  const before = new Date(boundary - 1).toISOString();
  const after = new Date(boundary).toISOString();
  const localDay = (offset: number) => new Date(boundary + 10 * 3_600_000 + offset * dayMs).toISOString().slice(0, 10);
  const policy = {
    origin: "gate", rule: "merge:auto", outcome: "done", at: after,
    saw: "acme/works#27 @ abc1234 +4/-2, checks 2/2", did: "merged (squash) (attempt first)",
  } as const;
  const yes = {
    origin: "inbound", rule: "inbound.relay", action: "relay", outcome: "done", at: before,
    saw: "Telegram yes for #a001", did: "relay owner recommendation", alertId: "a001", ownerProven: true,
  } as const;
  const human = { ...policy, rule: "human:a001", did: "approve relayed for Shaun (alert a001)" };
  const rows: Omit<AuditEntry, "id">[] = [
    { ...policy, at: before, outcome: "error" },
    { ...policy, at: before, outcome: "asked", did: "merge attempt" },
    policy,
    { ...policy, did: "merged (squash); gh exited non-zero (attempt retry)" },
    { ...policy, saw: "ACME/WORKS#27 @ ABC1234 +4/-2, checks 2/2" },
    { ...policy, saw: "acme/works#27 @ def1234 +4/-2, checks 2/2", at: before },
    { ...policy, saw: "acme/works#28 @ abc1234 +4/-2, checks 2/2" },
    { ...policy, saw: "acme/works#29 @ abc1234", outcome: "would" },
    { ...policy, saw: "acme/works#30 @ abc1234", outcome: "refused" },
    { ...policy, saw: "acme/works#31 @ abc1234", did: "relayed merge approval to the lead" },
    { ...policy, saw: "acme/works#32 @ abc1234", origin: "agent" },
    { ...policy, saw: "missing PR identity" },
    { ...policy, rule: "merge:human alert a002", did: "relayed merge approval to the lead" },
    { ...policy, rule: "merge:human alert a003" },
    human,
    yes,
    { ...human, rule: "human:a004" },
    { ...human, rule: "human:a005" },
    { ...yes, alertId: undefined, ownerProven: undefined, saw: "Telegram yes for #a006" },
    { ...yes, alertId: "a007", saw: "Telegram no for #a007", action: "deny", did: "relay denial" },
    { ...yes, alertId: "a008", saw: "Telegram relay for #a008", did: "relay owner message" },
    { ...yes, alertId: undefined, saw: "Telegram yes" },
  ];
  const alert = (id: string, fields: Partial<Alert> = {}): Alert => ({
    id, kind: "merge", threadId: "thread", project: "works", action: { type: "none" },
    codeHash: "0".repeat(64), fingerprint: id, sentAt: before, status: "resolved", ...fields,
  });
  const alerts = [
    alert("a001", { kind: "attention", title: "Ready for merging" }),
    alert("a004", { kind: "approval", ask: "May I merge this?" }),
    alert("a005", { kind: "approval", title: "Approve the tests?" }),
    alert("a006"), alert("a007"), alert("a008"),
  ];
  await Promise.all([
    writeFile(join(stateDir, "state.json"), JSON.stringify({
      paused: false, threads: {}, alerts: Object.fromEntries(alerts.map((item) => [item.id, item])), heldAlerts: [],
    })),
    writeFile(join(stateDir, "audit.jsonl"), rows.map((row, id) => JSON.stringify({ ...row, id: String(id) }) + "\n").join("")),
  ]);

  const result = approvals();
  expect(result.exit).toBe(0);
  expect(result.out.days).toHaveLength(14);
  expect(result.out.days.find((day: { date: string }) => day.date === localDay(0))).toEqual({
    date: localDay(0), total: 5, policy: 2, owner: 3,
  });
  expect(result.out.days.find((day: { date: string }) => day.date === localDay(-1))).toEqual({
    date: localDay(-1), total: 3, policy: 1, owner: 2,
  });
  expect(result.out.days.every((day: { date: string; total: number }) =>
    [localDay(0), localDay(-1)].includes(day.date) || day.total === 0)).toBe(true);
  expect(result.out.note).toBe("Excludes merges approved directly in T3 threads or by free-text Telegram replies.");
});

test("lists the requested number of days, newest first, including empty days", () => {
  const result = approvals("--days", "3");
  expect(result.exit).toBe(0);
  const days = result.out.days;
  expect(days).toHaveLength(3);
  expect(days).toEqual(days.map(({ date }: { date: string }) => ({ date, total: 0, policy: 0, owner: 0 })));
  expect(Date.parse(days[0].date) - Date.parse(days[1].date)).toBe(86_400_000);
  expect(Date.parse(days[1].date) - Date.parse(days[2].date)).toBe(86_400_000);
  expect(approvals("--days=1").out.days).toHaveLength(1);
  expect(approvals("--days", "90").out.days).toHaveLength(90);
});

const invalidArgs = [
  ["--days", "0"], ["--days", "91"], ["--days", "no"], ["--days", "1.5"],
  ["--days", "-1"], ["--days"], ["--days", "2", "--days", "3"], ["--other"],
];
for (const args of invalidArgs) {
  test(`rejects approvals arguments ${args.join(" ")}`, () => {
    const result = approvals(...args);
    expect(result.exit).toBe(1);
    expect(result.out.error).toContain("Usage: buddy approvals");
  });
}

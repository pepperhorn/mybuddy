import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const buddy = join(import.meta.dir, "../../bin/buddy");
const required = ["--saw", "observation", "--did", "recorded it", "--rule", "fixture"];
const valid = [...required, "--outcome", "done"];
let dir: string;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "mybuddy-log-"));
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

function log(args: readonly string[]) {
  const child = Bun.spawnSync([process.execPath, "--no-env-file", buddy, "log", ...args], {
    cwd: dir,
    env: { HOME: dir, MYBUDDY_STATE_DIR: dir },
  });
  return { exit: child.exitCode, out: JSON.parse(child.stdout.toString()) };
}

test.each([
  [[...valid, "--unknown"], "Usage: Unknown option '--unknown'"],
  [[...required, "--outcome"], "Usage: Option '--outcome <value>' argument missing"],
  [[...required, "--outcome", "invalid"], "Usage: Expected --outcome done|would|refused|asked|error"],
  [[...valid, "--saw", "again"], "Usage: Duplicate --saw"],
  [[...valid, "--project="], "Usage: Expected a value for --project"],
  [["--outcome", "done"], "Usage: Required options: --saw, --did, --rule, --outcome"],
] as const)("buddy log reports invalid arguments %j without writing an entry", async (args, message) => {
  expect(log(args)).toEqual({ exit: 1, out: { exit: 1, error: message } });
  expect(await Bun.file(join(dir, "audit.jsonl")).exists()).toBe(false);
});

test("buddy log writes a valid entry with agent provenance", async () => {
  const { exit, out } = log([...valid, "--thread", "t1", "--project=studio"]);
  expect(exit).toBe(0);
  expect(out).toMatchObject({
    saw: "observation", did: "recorded it", rule: "fixture", outcome: "done",
    threadId: "t1", project: "studio", origin: "agent",
  });
  const { exit: reportedExit, ...entry } = out;
  expect(reportedExit).toBe(0);
  expect(JSON.parse(await readFile(join(dir, "audit.jsonl"), "utf8"))).toEqual(entry);
});

test("buddy log preserves audit write errors", async () => {
  const path = join(dir, "audit.jsonl");
  await writeFile(path, "{partial");
  expect(log(valid)).toEqual({
    exit: 1, out: { exit: 1, error: "Incomplete last line in audit.jsonl" },
  });
  expect(await readFile(path, "utf8")).toBe("{partial");
});

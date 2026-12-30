import { expect, test } from "bun:test";
import { mkdir, readdir } from "node:fs/promises";
import { join } from "node:path";
import { parseFlags } from "../../src/gate/args";
import { ctx, useTempState } from "./helpers";

useTempState();

test.each([
  [["--badflag"], /^Usage: Unknown option '--badflag'/],
  [["--pr"], /^Usage: Option '--pr <value>' argument missing/],
  [["positional"], /^Usage: Unexpected argument 'positional'/],
  [["--pr="], /^Usage: Expected a value for --pr$/],
  [["--pr=one", "--pr=two"], /^Usage: Duplicate --pr$/],
  [["--human=yes"], /^Usage: Option '--human' does not take an argument/],
])("parseFlags reports %j as a usage error", (args, message) => {
  expect(() => parseFlags(args, { pr: "string", human: "boolean" })).toThrow(message);
});

test.each([
  [["gate", "merge", "--pr"], /^Usage: Option '--pr <value>' argument missing/],
  [["gate", "merge", "--badflag"], /^Usage: Unknown option '--badflag'/],
  [["reconcile", "--thread"], /^Usage: Option '--thread <value>' argument missing/],
])("buddy %j returns a usage error", async (args, message) => {
  const home = join(ctx.dir, "home");
  const stateDir = join(ctx.dir, "state");
  await Promise.all([mkdir(home), mkdir(stateDir)]);
  const child = Bun.spawnSync([process.execPath, "--no-env-file", join(import.meta.dir, "../../bin/buddy"), ...args], {
    cwd: ctx.dir, env: { HOME: home, MYBUDDY_STATE_DIR: stateDir }, stdout: "pipe", stderr: "pipe",
  });
  expect(child.exitCode).toBe(1);
  expect(child.stderr.toString()).toBe("");
  expect(JSON.parse(child.stdout.toString())).toEqual({ error: expect.stringMatching(message), exit: 1 });
  if (args[0] === "reconcile") expect(await readdir(stateDir)).toEqual([]);
});

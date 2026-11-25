import {
  expect,
  test,
} from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runStateDir, stateDir } from "./setup";

test("setup isolates tests imported across multiple lines", () => {
  const previous = stateDir();
  try {
    process.env.MYBUDDY_STATE_DIR = `${previous}-other`;
    expect(stateDir()).toBe(runStateDir);
  } finally {
    process.env.MYBUDDY_STATE_DIR = previous;
  }
});

test.each([
  ["aliased.test.ts", ": expected"],
  ["aliased-probe.ts", ": expected"],
  ["unsupported.test.mts", ": expected a .ts test, found .mts"],
  ["assertion.test.ts", ":5:13"],
])("setup reports the expected diagnostic for %s", (fixture, diagnostic) => {
  const HOME = mkdtempSync(join(tmpdir(), "mybuddy-setup-test-"));
  try {
    const path = join(import.meta.dir, ".fixtures", fixture);
    const child = Bun.spawnSync([process.execPath, "--no-env-file", "test", path], {
      env: { HOME, TMPDIR: HOME, MYBUDDY_STATE_DIR: HOME },
      stderr: "pipe",
      timeout: 10_000,
    });
    expect(child.exitCode).toBe(1);
    expect(child.stderr.toString()).toContain(`${path}${diagnostic}`);
    expect(child.stderr.toString()).not.toContain("unprotected fixture");
  } finally {
    rmSync(HOME, { recursive: true, force: true });
  }
});

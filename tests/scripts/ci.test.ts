import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const sha = "1234567890ab".padEnd(40, "0");
const origin = "https://github.com/example/mybuddy";
let dir: string;
let logs: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "mybuddy-ci-test-"));
  logs = join(dir, "ci-logs");
  writeFileSync(join(dir, "stub"), `#!/bin/sh
case "\${0##*/} $*" in
  'git rev-parse HEAD') echo "$SHA" ;;
  'git status --porcelain --untracked-files=all')
    printf '%s' "$DIRTY"
    if [ -f "$MYBUDDY_STATE_DIR/changed" ]; then echo '?? changed'; fi ;;
  'git ls-remote --heads --tags origin') printf '%s' "$REMOTE" ;;
  'git remote get-url origin') echo "${origin}" ;;
  'gh repo view ${origin} --json nameWithOwner --jq .nameWithOwner') echo example/mybuddy ;;
  'gh api '*) printf '%s\n' "$@" > "$MYBUDDY_STATE_DIR/payload"; exit "$POST_EXIT" ;;
  'bun test')
    if [ "$DIRTY_AFTER" = 1 ]; then touch "$MYBUDDY_STATE_DIR/changed"; fi
    if [ "$TEST_EXIT" = 0 ]; then echo '287 pass'; else
      echo 'tests/alpha.test.ts:'
      printf '\\033[31m(fail)\\033[0m Suite > first [0.32ms]\n' >&2
      echo 'tests/beta.test.ts:'
      echo '(fail) second' >&2
      echo 'tests/load.test.ts:'
      echo '# Unhandled error between tests' >&2
    fi
    exit "$TEST_EXIT" ;;
  'bunx tsc --noEmit') echo 'typecheck output' >&2; exit "$TSC_EXIT" ;;
  *) exit 97 ;;
esac
`, { mode: 0o700 });
  for (const command of ["bun", "bunx", "gh", "git"]) symlinkSync("stub", join(dir, command));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

function run(report = false, env: Record<string, string> = {}) {
  const result = Bun.spawnSync([process.execPath, "--no-env-file", join(import.meta.dir, "../../scripts/ci.ts"),
    ...(report ? ["--report"] : [])], {
    env: {
      PATH: `${dir}:/usr/bin:/bin`, MYBUDDY_STATE_DIR: dir, SHA: sha,
      TEST_EXIT: "0", TSC_EXIT: "0", POST_EXIT: "0", REMOTE: `${sha}\trefs/heads/topic\n`, ...env,
    },
  });
  const stdout = result.stdout.toString();
  const path = stdout.trimEnd().split("\n").at(-1)?.replace(/^Log: /, "") ?? "";
  expect(path).toStartWith(`${logs}/`);
  expect(readFileSync(path, "utf8")).toBe(stdout);
  return { stdout, exit: result.exitCode, path };
}

test("records both checks and prints failing test names with their own files", () => {
  const { stdout, exit } = run(false, { TEST_EXIT: "1", TSC_EXIT: "2" });
  expect(exit).toBe(1);
  expect(stdout).toContain("typecheck output");
  expect(stdout).toContain("FAIL tests/alpha.test.ts — Suite > first\nFAIL tests/beta.test.ts — second\n");
  expect(stdout).toContain("FAIL tests/load.test.ts — unhandled error between tests");
  expect(readdirSync(dir)).not.toContain("payload");
});

test("retains the latest 50 logs and leaves other files alone", () => {
  mkdirSync(logs);
  for (let i = 0; i < 51; i++) {
    writeFileSync(join(logs, `2020-01-01T00:00:${String(i).padStart(2, "0")}.000Z-${sha.slice(0, 12)}-1.log`), "");
  }
  writeFileSync(join(logs, "notes.log"), "");
  const { exit, path } = run();
  expect(exit).toBe(0);
  expect(path).toMatch(/T\d\d:\d\d:\d\d\.\d{3}Z-1234567890ab-\d+\.log$/);
  expect(readdirSync(logs)).toHaveLength(51);
  expect(readdirSync(logs).sort()[0]).toStartWith("2020-01-01T00:00:02");
  expect(readdirSync(logs)).toContain("notes.log");
});

test.each([
  [{ DIRTY: "?? file" }, "working tree is not clean"],
  [{ DIRTY_AFTER: "1" }, "working tree is not clean"],
  [{ REMOTE: "" }, "HEAD is not on origin"],
] as const)("refuses to report with %j without failing the checks", (env, reason) => {
  const result = run(true, env);
  expect(result.exit).toBe(0);
  expect(result.stdout).toContain(reason);
  expect(readdirSync(dir)).not.toContain("payload");
});

test.each([
  ["0", "0", "success", "287 pass, tsc clean", 0],
  ["2", "0", "failure", "287 pass, tsc failed", 2],
  ["0", "1", "success", "287 pass, tsc clean", 0],
])("posts the exact commit status (tsc %s, gh %s)", (tsc, post, state, description, exit) => {
  const result = run(true, { TSC_EXIT: tsc, POST_EXIT: post });
  expect(result.exit).toBe(exit);
  expect(result.stdout).toContain(post === "0" ? `Posted local-ci: ${state}` : "Could not post local-ci");
  expect(readFileSync(join(dir, "payload"), "utf8").trimEnd().split("\n")).toEqual([
    "api", "--hostname", "github.com", "--method", "POST", "--silent", `repos/example/mybuddy/statuses/${sha}`,
    "-f", "context=local-ci", "-f", `state=${state}`, "-f", `description=${description}`,
  ]);
});

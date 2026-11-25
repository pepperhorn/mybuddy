import { appendFileSync, mkdirSync, mkdtempSync, readdirSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { stateDirectory } from "../src/core/storage";

function capture(...command: string[]): string | undefined {
  const result = Bun.spawnSync(command, { stdout: "pipe", stderr: "ignore" });
  return result.success ? result.stdout.toString().trim() : undefined;
}

const clean = () => capture("git", "status", "--porcelain", "--untracked-files=all") === "";

function report(sha: string, startedClean: boolean, ok: boolean, description: string): string {
  try {
    if (!startedClean || !clean()) return "Not reporting local-ci: working tree is not clean.";
    if (capture("git", "rev-parse", "HEAD") !== sha) return "Not reporting local-ci: HEAD changed during checks.";
    const origin = capture("git", "remote", "get-url", "origin");
    const repo = origin && capture("gh", "repo", "view", origin, "--json", "nameWithOwner", "--jq", ".nameWithOwner");
    if (!repo) return "Not reporting local-ci: could not resolve origin on GitHub. Check origin, gh auth, and network access.";
    const published = capture("gh", "api", "--hostname", "github.com", "--method", "GET", "--silent", `repos/${repo}/commits/${sha}`);
    if (published === undefined) return "Not reporting local-ci: GitHub could not verify HEAD on origin. Check that HEAD is pushed, gh auth, and network access.";
    const state = ok ? "success" : "failure";
    const posted = capture("gh", "api", "--hostname", "github.com", "--method", "POST", "--silent",
      `repos/${repo}/statuses/${sha}`, "-f", "context=local-ci", "-f", `state=${state}`, "-f", `description=${description}`);
    return posted === undefined ? "Could not post local-ci status with gh." : `Posted local-ci: ${state} for ${sha}.`;
  } catch {
    return "Could not report local-ci: git or gh could not run.";
  }
}

function failingTests(output: string): string[] {
  const failures: string[] = [];
  let file = "";
  for (const line of output.split(/\r?\n/)) {
    const heading = line.match(/^(.+[._](?:test|spec)\.[cm]?[jt]sx?):$/);
    if (heading) file = heading[1];
    const failure = line.match(/^\(fail\) (.+?)(?: \[[\d.]+(?:ms|s)\])?$/);
    if (failure) failures.push(file ? `${file} — ${failure[1]}` : failure[1]);
    if (file && line === "# Unhandled error between tests") failures.push(`${file} — unhandled error between tests`);
  }
  return failures;
}

async function run(log: string, command: string[], env?: NodeJS.ProcessEnv): Promise<number> {
  print(log, `$ ${command.join(" ")}`);
  try {
    // Merge streams before reading so each failure stays with its file heading.
    const child = Bun.spawn(["bash", "-c", 'exec "$@" 2>&1', "ci", ...command], { stdout: "pipe", env });
    for await (const chunk of child.stdout) {
      appendFileSync(log, chunk);
      process.stdout.write(chunk);
    }
    return await child.exited;
  } catch (error) {
    print(log, `Could not run ${command[0]}: ${error}`);
    return 1;
  }
}

function print(log: string, message: string) {
  appendFileSync(log, `${message}\n`);
  console.log(message);
}

const args = Bun.argv.slice(2);
if (args.length > 1 || (args.length === 1 && args[0] !== "--report")) {
  console.error("Usage: bun run ci [--report]");
  process.exit(2);
}
const sha = capture("git", "rev-parse", "HEAD");
if (!sha) throw new Error("Local CI requires a Git checkout with a HEAD commit.");
const wantsReport = args.includes("--report");
const startedClean = wantsReport && clean();
const dir = join(stateDirectory(), "ci-logs");
mkdirSync(dir, { recursive: true, mode: 0o700 });
const log = join(dir, `${new Date().toISOString()}-${sha.slice(0, 12)}-${process.pid}.log`);
writeFileSync(log, "", { flag: "wx", mode: 0o600 });
const testDir = mkdtempSync(join(tmpdir(), "mybuddy-ci-"));
const tests = await run(log, ["bun", "test"], { ...process.env, MYBUDDY_STATE_DIR: testDir });
rmSync(testDir, { recursive: true, force: true });
const output = Bun.stripANSI(await Bun.file(log).text());
const tsc = await run(log, ["bunx", "tsc", "--noEmit"]);
const pass = output.match(/^\s*(\d+) pass\s*$/m)?.[1];
const fail = output.match(/^\s*(\d+) fail\s*$/m)?.[1];
const testSummary: string[] = [];
if (tests) testSummary.push(fail && fail !== "0" ? `${fail} fail` : "tests failed");
if (pass) testSummary.push(`${pass} pass`);
const description = `${testSummary.join(", ") || "tests passed"}; tsc ${tsc ? "failed" : "clean"}`.slice(0, 140);
print(log, description);
if (tests) {
  for (const failure of failingTests(output)) print(log, `FAIL ${failure}`);
}
if (wantsReport) print(log, report(sha, startedClean, !tests && !tsc, description));

const logs = readdirSync(dir).filter((name) => /^\d{4}-[\dTZ:.\-]+-[a-f0-9]{12}-\d+\.log$/.test(name));
for (const name of logs.sort().reverse().slice(50)) unlinkSync(join(dir, name));
print(log, `Log: ${log}`);
process.exitCode = tests || tsc;

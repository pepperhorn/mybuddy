import { afterEach, beforeEach } from "bun:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { GhResult, GhRunner } from "../../src/github/pr";

export const SHA = "abc1234abc1234abc1234abc1234abc1234abc1";
export const PR_URL = "https://github.com/acme/app/pull/7";

export const ctx = { dir: "" };
let previous: string | undefined;

export function useTempState(): void {
  beforeEach(async () => {
    ctx.dir = await mkdtemp(join(tmpdir(), "mybuddy-gate-"));
    previous = process.env.MYBUDDY_STATE_DIR;
    process.env.MYBUDDY_STATE_DIR = ctx.dir;
  });
  afterEach(async () => {
    if (previous === undefined) delete process.env.MYBUDDY_STATE_DIR;
    else process.env.MYBUDDY_STATE_DIR = previous;
    await rm(ctx.dir, { recursive: true, force: true });
  });
}

export async function policyFile(yaml = "dry_run: false\nprojects:\n  app:\n    repo: acme/app\n"): Promise<string> {
  const path = join(ctx.dir, "policy.yaml");
  await writeFile(path, yaml);
  return path;
}

export interface FakeOptions {
  view?: Record<string, unknown>;
  checks?: unknown[] | "none" | "error";
  checksCode?: number;
  filePages?: unknown[][];
  threadPages?: { resolved: boolean }[][];
  defaultBranch?: string;
  mergeCode?: number;
}

const ok = (stdout: string): GhResult => ({ code: 0, stdout, stderr: "" });

/** A fake `gh`. Records every call; nothing touches the network. */
export function fakeGh(o: FakeOptions = {}): { gh: GhRunner; calls: string[][]; merges: string[][] } {
  const calls: string[][] = [];
  const merges: string[][] = [];
  const gh: GhRunner = async (args) => {
    calls.push(args);
    const [a, b] = args;
    if (a === "pr" && b === "view") {
      return ok(JSON.stringify({
        number: 7, url: PR_URL, headRefOid: SHA, isDraft: false, baseRefName: "main",
        additions: 10, deletions: 5, state: "OPEN", ...o.view,
      }));
    }
    if (a === "pr" && b === "checks") {
      if (o.checks === "none") return { code: 1, stdout: "", stderr: "no checks reported on the 'x' branch" };
      if (o.checks === "error") return { code: 1, stdout: "", stderr: "HTTP 502" };
      return { code: o.checksCode ?? 0, stdout: JSON.stringify(o.checks ?? [{ bucket: "pass" }]), stderr: "" };
    }
    if (a === "pr" && b === "merge") {
      merges.push(args);
      return { code: o.mergeCode ?? 0, stdout: "", stderr: "" };
    }
    if (a === "api" && args.includes("graphql")) {
      const pages = o.threadPages ?? [[]];
      const cursor = args.find((x) => x.startsWith("cursor="));
      const index = cursor ? Number(cursor.slice(7)) : 0;
      return ok(JSON.stringify({ data: { repository: {
        defaultBranchRef: { name: o.defaultBranch ?? "main" },
        pullRequest: { reviewThreads: {
          nodes: pages[index].map((t) => ({ isResolved: t.resolved })),
          pageInfo: { hasNextPage: index + 1 < pages.length, endCursor: String(index + 1) },
        } },
      } } }));
    }
    if (a === "api") return ok(JSON.stringify(o.filePages ?? [[{ filename: "src/a.ts", status: "modified" }]]));
    throw new Error(`unexpected gh call: ${args.join(" ")}`);
  };
  return { gh, calls, merges };
}

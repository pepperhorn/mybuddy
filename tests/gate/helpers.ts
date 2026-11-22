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
  /** Overrides for every `gh pr view` answer. */
  view?: Record<string, unknown>;
  /** Overrides per `gh pr view` call, in order; the last one repeats. */
  views?: Record<string, unknown>[];
  checks?: unknown[] | "none" | "error";
  checksCode?: number;
  filePages?: unknown[][];
  threadPages?: { resolved: boolean }[][];
  /** Replaces the whole GraphQL `data.repository` answer. */
  graphqlRepository?: unknown;
  defaultBranch?: string;
  /** Default branch reported by `gh api repos/<repo>` (the pre-merge check). */
  repoDefaultBranch?: string[];
  mergeCode?: number;
  /** Return a result to take over a call. `n` counts calls so far (0-based). */
  intercept?: (args: string[], n: number) => GhResult | undefined;
}

const ok = (stdout: string): GhResult => ({ code: 0, stdout, stderr: "" });

/** A fake `gh`. Records every call; nothing touches the network. */
export function fakeGh(o: FakeOptions = {}): { gh: GhRunner; calls: string[][]; merges: string[][] } {
  const calls: string[][] = [];
  const merges: string[][] = [];
  const filePages = o.filePages ?? [[{ filename: "src/a.ts", status: "modified" }]];
  const rows = filePages.reduce((n, p) => n + p.length, 0);
  let views = 0;
  let repoReads = 0;
  const viewAt = (i: number) => ({
    number: 7, url: PR_URL, headRefOid: SHA, isDraft: false, baseRefName: "main", additions: 10, deletions: 5,
    state: "OPEN", changedFiles: rows, updatedAt: "2026-01-01T00:00:00Z",
    ...(o.views ? o.views[Math.min(i, o.views.length - 1)] : {}),
    ...o.view,
  });
  const gh: GhRunner = async (args) => {
    const n = calls.length;
    calls.push(args);
    const hijacked = o.intercept?.(args, n);
    if (hijacked) return hijacked;
    const [a, b] = args;
    if (a === "pr" && b === "view") return ok(JSON.stringify(viewAt(views++)));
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
      const v = viewAt(0);
      return ok(JSON.stringify({ data: { repository: o.graphqlRepository ?? {
        defaultBranchRef: { name: o.defaultBranch ?? "main" },
        pullRequest: { headRefOid: v.headRefOid, baseRefName: v.baseRefName, reviewThreads: {
          nodes: pages[index].map((t) => ({ isResolved: t.resolved })),
          pageInfo: { hasNextPage: index + 1 < pages.length, endCursor: String(index + 1) },
        } },
      } } }));
    }
    const path = args[args.length - 1];
    if (a === "api" && /\/pulls\/\d+\/files/.test(path)) return ok(JSON.stringify(filePages));
    if (a === "api" && /^repos\/[^/]+\/[^/]+$/.test(path)) {
      const seq = o.repoDefaultBranch ?? ["main"];
      return ok(JSON.stringify({ default_branch: seq[Math.min(repoReads++, seq.length - 1)] }));
    }
    throw new Error(`unexpected gh call: ${args.join(" ")}`);
  };
  return { gh, calls, merges };
}

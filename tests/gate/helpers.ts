import { afterEach, beforeEach } from "bun:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { GhResult, GhRunner } from "../../src/github/pr";
import { runStateDir, stateDir } from "../setup";

export const SHA = "abc1234abc1234abc1234abc1234abc1234abc1";
export const PR_URL = "https://github.com/acme/app/pull/7";

export const ctx = { get dir() { return stateDir(); } };
let fixtureDir: string;

export function useTempState(): void {
  beforeEach(async () => {
    fixtureDir = await mkdtemp(join(tmpdir(), "mybuddy-gate-"));
    process.env.MYBUDDY_STATE_DIR = fixtureDir;
  });
  afterEach(async () => {
    process.env.MYBUDDY_STATE_DIR = runStateDir;
    await rm(fixtureDir, { recursive: true, force: true });
  });
}

export async function policyFile(yaml = "dry_run: false\nprojects:\n  app:\n    repo: acme/app\n"): Promise<string> {
  const path = join(ctx.dir, "policy.yaml");
  await writeFile(path, yaml);
  return path;
}

export const BASE_SHA = "ba5e000ba5e000ba5e000ba5e000ba5e000ba5e0";
export const PASS = { status: "completed", conclusion: "success" };
export const FAIL = { status: "completed", conclusion: "failure" };
export const PENDING = { status: "in_progress", conclusion: null };

export interface FakeOptions {
  /** Overrides for every PR metadata answer. */
  view?: Record<string, unknown>;
  /** Overrides per metadata call, in order (0 first read, 1 pre-merge check, 2 post-merge read); the last one repeats. */
  views?: Record<string, unknown>[];
  /** Check runs for the head commit. Default: one passing run. */
  runs?: Record<string, unknown>[];
  /** `head_sha` reported on every check run (default: the commit asked for). */
  runsHeadSha?: string;
  /** Legacy commit statuses for the head commit. Default: none. */
  statuses?: Record<string, unknown>[];
  /** Rows of the compare endpoint, per page. */
  filePages?: unknown[][];
  threadPages?: { resolved: boolean }[][];
  /** Replaces the review-thread `pullRequest` object. */
  threadsPullRequest?: unknown;
  /** Default branch reported by the metadata query; one per call, the last repeats. */
  defaultBranch?: string | string[];
  phOrch?: boolean;
  mergeCode?: number;
  /** Whether a `gh pr merge` call actually merges the PR on GitHub (default: when it exits 0). */
  mergeLands?: boolean;
  /** Per-call check runs for the head commit (0 = first read); the last repeats. Overrides `runs`. */
  runsAt?: Record<string, unknown>[][];
  /** Per-call review threads (0 = first read); the last repeats. Overrides `threadPages`. */
  threadsAt?: { resolved: boolean }[][][];
  /** Return a result to take over a call. `n` counts calls so far (0-based). */
  intercept?: (args: string[], n: number) => GhResult | undefined;
}

const ok = (stdout: string): GhResult => ({ code: 0, stdout, stderr: "" });
const row = { filename: "src/a.ts", status: "modified", additions: 10, deletions: 5 };

export const isThreads = (a: string[]) => a.some((x) => x.startsWith("query=") && x.includes("reviewThreads"));
export const isMeta = (a: string[]) => a.includes("graphql") && !isThreads(a);

/** A fake `gh`. Records every call; nothing touches the network. */
export function fakeGh(o: FakeOptions = {}): { gh: GhRunner; calls: string[][]; merges: string[][]; deletes: string[][] } {
  const calls: string[][] = [];
  const merges: string[][] = [];
  const deletes: string[][] = [];
  let landed = false;
  let runReads = 0;
  let threadReads = 0;
  const filePages = o.filePages ?? [[row]];
  const rows = filePages.flat() as { additions?: number; deletions?: number }[];
  let metas = 0;
  const viewAt = (i: number) => ({
    number: 7, url: PR_URL, headRefOid: SHA, baseRefOid: BASE_SHA, baseRefName: "main", isDraft: false, state: "OPEN",
    additions: rows.reduce((n, r) => n + (r.additions ?? 0), 0),
    deletions: rows.reduce((n, r) => n + (r.deletions ?? 0), 0),
    changedFiles: rows.length,
    ...(landed ? { state: "MERGED" } : {}),
    ...(o.views ? o.views[Math.min(i, o.views.length - 1)] : {}),
    ...o.view,
  });
  const gh: GhRunner = async (args) => {
    const n = calls.length;
    calls.push(args);
    const hijacked = o.intercept?.(args, n);
    if (hijacked) return hijacked;
    const [a, b] = args;
    if (a === "pr" && b === "merge") {
      merges.push(args);
      landed = o.mergeLands ?? (o.mergeCode ?? 0) === 0;
      return { code: o.mergeCode ?? 0, stdout: "", stderr: "" };
    }
    if (a === "api" && args.includes("graphql")) {
      if (isThreads(args)) {
        const pages = o.threadsAt ? o.threadsAt[Math.min(threadReads, o.threadsAt.length - 1)] : (o.threadPages ?? [[]]);
        const cursor = args.find((x) => x.startsWith("cursor="));
        const index = cursor ? Number(cursor.slice(7)) : 0;
        if (!cursor) threadReads++;
        const v = viewAt(0);
        return ok(JSON.stringify({ data: { repository: { pullRequest: o.threadsPullRequest ?? {
          headRefOid: v.headRefOid, baseRefOid: v.baseRefOid, baseRefName: v.baseRefName, reviewThreads: {
            nodes: pages[index].map((t) => ({ isResolved: t.resolved })),
            pageInfo: { hasNextPage: index + 1 < pages.length, endCursor: String(index + 1) },
          } } } } }));
      }
      const i = metas++;
      const names = Array.isArray(o.defaultBranch) ? o.defaultBranch : [o.defaultBranch ?? "main"];
      return ok(JSON.stringify({ data: { repository: {
        defaultBranchRef: { name: names[Math.min(i, names.length - 1)] },
        pullRequest: viewAt(i),
      } } }));
    }
    const path = args[args.length - 1];
    if (a === "api" && path.includes("/contents/.ph-orch.json?")) {
      return o.phOrch ? ok("HTTP/2.0 200 OK\r\n\r\n{}")
        : { code: 1, stdout: "HTTP/2.0 404 Not Found\r\n\r\n{}", stderr: "gh: Not Found (HTTP 404)" };
    }
    if (a === "api" && args.includes("DELETE")) {
      deletes.push(args);
      return { code: 0, stdout: "", stderr: "" };
    }
    let m: RegExpExecArray | null;
    if (a === "api" && (m = /\/commits\/([^/]+)\/check-runs/.exec(path))) {
      const set = o.runsAt ? o.runsAt[Math.min(runReads++, o.runsAt.length - 1)] : (o.runs ?? [PASS]);
      const runs = set.map((r) => ({ head_sha: o.runsHeadSha ?? m![1], ...r }));
      return ok(JSON.stringify([{ total_count: runs.length, check_runs: runs }]));
    }
    if (a === "api" && (m = /\/commits\/([^/]+)\/status/.exec(path))) {
      const statuses = o.statuses ?? [];
      return ok(JSON.stringify([{ sha: m[1], state: statuses.length ? "success" : "pending", total_count: statuses.length, statuses }]));
    }
    if (a === "api" && /\/compare\//.test(path)) return ok(JSON.stringify(filePages.map((files) => ({ files }))));
    throw new Error(`unexpected gh call: ${args.join(" ")}`);
  };
  return { gh, calls, merges, deletes };
}

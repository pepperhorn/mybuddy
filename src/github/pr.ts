import type { ProjectPolicy } from "../core/types";

export interface GhResult { code: number; stdout: string; stderr: string }
/** Runs `gh <args>`. Injected so tests never touch GitHub. */
export type GhRunner = (args: string[]) => Promise<GhResult>;

export interface PrFacts {
  repo: string;
  number: number;
  headSha: string;
  isDraft: boolean;
  baseRef: string;
  defaultBranch: string;
  additions: number;
  deletions: number;
  /** Every path the PR touches, including the previous name of a renamed file. */
  files: string[];
  checks: { total: number; passed: number; failed: number; pending: number };
  unresolvedThreads: number;
  state: "OPEN" | "MERGED" | "CLOSED";
}

const GH_TIMEOUT_MS = 60_000;
const PR_URL = /^https:\/\/github\.com\/([\w.-]+)\/([\w.-]+)\/pull\/(\d+)\/?$/;

export const defaultGh: GhRunner = async (args) => {
  const child = Bun.spawn(["gh", ...args], { stdout: "pipe", stderr: "pipe", stdin: "ignore" });
  const timer = setTimeout(() => child.kill(), GH_TIMEOUT_MS);
  try {
    const [code, stdout, stderr] = await Promise.all([
      child.exited,
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
    ]);
    return { code, stdout, stderr };
  } finally {
    clearTimeout(timer);
  }
};

export function parsePrUrl(url: string): { repo: string; number: number } {
  const m = PR_URL.exec(url);
  if (!m) throw new Error("Expected a https://github.com/<owner>/<name>/pull/<n> URL");
  return { repo: `${m[1]}/${m[2]}`, number: Number(m[3]) };
}

export function samePr(a: { repo: string; number: number }, b: { repo: string; number: number }): boolean {
  return a.repo.toLowerCase() === b.repo.toLowerCase() && a.number === b.number;
}

function fail(what: string): never {
  throw new Error(`gh ${what} failed`);
}

function json(result: GhResult, what: string): unknown {
  if (result.code !== 0) fail(what);
  try {
    return JSON.parse(result.stdout);
  } catch {
    return fail(what);
  }
}

function obj(v: unknown, what: string): Record<string, unknown> {
  if (!v || typeof v !== "object" || Array.isArray(v)) throw new Error(`Unexpected gh ${what} output`);
  return v as Record<string, unknown>;
}

function str(v: unknown, what: string): string {
  if (typeof v !== "string" || v === "") throw new Error(`Unexpected gh ${what} output`);
  return v;
}

function int(v: unknown, what: string): number {
  if (typeof v !== "number" || !Number.isSafeInteger(v) || v < 0) throw new Error(`Unexpected gh ${what} output`);
  return v;
}

async function getChecks(url: string, gh: GhRunner): Promise<PrFacts["checks"]> {
  const r = await gh(["pr", "checks", url, "--json", "bucket"]);
  // gh exits non-zero for failing (1) and pending (8) checks but still prints the JSON.
  let rows: unknown;
  try {
    rows = JSON.parse(r.stdout);
  } catch {
    // A repo with no CI exits non-zero with "no checks reported" and no JSON.
    if (/no checks reported/i.test(r.stderr)) return { total: 0, passed: 0, failed: 0, pending: 0 };
    return fail("pr checks");
  }
  if (!Array.isArray(rows)) throw new Error("Unexpected gh pr checks output");
  const checks = { total: 0, passed: 0, failed: 0, pending: 0 };
  for (const row of rows) {
    checks.total++;
    // Unknown buckets count as pending so that anything unexpected blocks a merge.
    switch (obj(row, "pr checks").bucket) {
      case "pass":
      case "skipping":
        checks.passed++;
        break;
      case "fail":
      case "cancel":
        checks.failed++;
        break;
      default:
        checks.pending++;
    }
  }
  return checks;
}

async function getFiles(repo: string, n: number, gh: GhRunner): Promise<string[]> {
  const r = await gh(["api", "--paginate", "--slurp", `repos/${repo}/pulls/${n}/files?per_page=100`]);
  const pages = json(r, "api files");
  if (!Array.isArray(pages)) throw new Error("Unexpected gh api files output");
  const files = new Set<string>();
  for (const page of pages) {
    if (!Array.isArray(page)) throw new Error("Unexpected gh api files output");
    for (const f of page) {
      const row = obj(f, "api files");
      files.add(str(row.filename, "api files"));
      // Moving a protected file away still changes it.
      if (row.previous_filename !== undefined) files.add(str(row.previous_filename, "api files"));
    }
  }
  return [...files];
}

const REVIEW_QUERY = `query($owner:String!,$name:String!,$number:Int!,$cursor:String){
  repository(owner:$owner,name:$name){
    defaultBranchRef{name}
    pullRequest(number:$number){reviewThreads(first:100,after:$cursor){nodes{isResolved}pageInfo{hasNextPage endCursor}}}
  }
}`;

async function getReviewInfo(repo: string, n: number, gh: GhRunner): Promise<{ defaultBranch: string; unresolved: number }> {
  const [owner, name] = repo.split("/");
  let cursor: string | undefined;
  let unresolved = 0;
  let defaultBranch = "";
  for (let page = 0; page < 50; page++) {
    const args = ["api", "graphql", "-f", `query=${REVIEW_QUERY}`, "-f", `owner=${owner}`, "-f", `name=${name}`, "-F", `number=${n}`];
    if (cursor) args.push("-f", `cursor=${cursor}`);
    const data = obj(obj(json(await gh(args), "api graphql"), "graphql").data, "graphql");
    const repository = obj(data.repository, "graphql");
    defaultBranch = str(obj(repository.defaultBranchRef, "graphql").name, "graphql");
    const threads = obj(obj(repository.pullRequest, "graphql").reviewThreads, "graphql");
    if (!Array.isArray(threads.nodes)) throw new Error("Unexpected gh graphql output");
    for (const t of threads.nodes) if (obj(t, "graphql").isResolved !== true) unresolved++;
    const info = obj(threads.pageInfo, "graphql");
    if (info.hasNextPage !== true) return { defaultBranch, unresolved };
    cursor = str(info.endCursor, "graphql");
  }
  throw new Error("Too many review threads to count");
}

export async function getPr(url: string, gh: GhRunner = defaultGh): Promise<PrFacts> {
  const wanted = parsePrUrl(url);
  const view = obj(
    json(
      await gh(["pr", "view", url, "--json", "number,url,headRefOid,isDraft,baseRefName,additions,deletions,state"]),
      "pr view",
    ),
    "pr view",
  );
  // Identity comes from GitHub's answer, not from the caller's string.
  const actual = parsePrUrl(str(view.url, "pr view"));
  if (int(view.number, "pr view") !== actual.number) throw new Error("Unexpected gh pr view output");
  if (actual.number !== wanted.number) throw new Error("gh returned a different pull request");
  const state = view.state;
  if (state !== "OPEN" && state !== "MERGED" && state !== "CLOSED") throw new Error("Unexpected gh pr view output");

  const [checks, files, review] = await Promise.all([
    getChecks(url, gh),
    getFiles(actual.repo, actual.number, gh),
    getReviewInfo(actual.repo, actual.number, gh),
  ]);
  if (typeof view.isDraft !== "boolean") throw new Error("Unexpected gh pr view output");
  return {
    repo: actual.repo,
    number: actual.number,
    headSha: str(view.headRefOid, "pr view"),
    isDraft: view.isDraft,
    baseRef: str(view.baseRefName, "pr view"),
    defaultBranch: review.defaultBranch,
    additions: int(view.additions, "pr view"),
    deletions: int(view.deletions, "pr view"),
    files,
    checks,
    unresolvedThreads: review.unresolved,
    state,
  };
}

/** The only code path that merges. Pinned to the head SHA that was judged. */
export async function mergePr(
  facts: PrFacts,
  method: ProjectPolicy["merge_method"],
  gh: GhRunner = defaultGh,
): Promise<void> {
  const r = await gh([
    "pr", "merge", String(facts.number),
    "--repo", facts.repo,
    `--${method}`,
    "--match-head-commit", facts.headSha,
    "--delete-branch",
  ]);
  if (r.code !== 0) throw new Error("gh pr merge failed");
}

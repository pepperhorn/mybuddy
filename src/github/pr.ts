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

/**
 * Raised when GitHub's facts cannot be collected or trusted. The message is a
 * fixed, safe label: never subprocess output, file contents or codes.
 */
export class PrFactsError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PrFactsError";
  }
}

const HOST = "github.com";
const GH_TIMEOUT_MS = 60_000;
/** GitHub's list-files endpoint never returns more than this many files. */
export const FILES_ENDPOINT_CAP = 3000;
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
  if (!m) throw new PrFactsError("not a https://github.com/<owner>/<name>/pull/<n> URL");
  return { repo: `${m[1]}/${m[2]}`, number: Number(m[3]) };
}

export function samePr(a: { repo: string; number: number }, b: { repo: string; number: number }): boolean {
  return a.repo.toLowerCase() === b.repo.toLowerCase() && a.number === b.number;
}

export function canonicalUrl(pr: { repo: string; number: number }): string {
  return `https://${HOST}/${pr.repo}/pull/${pr.number}`;
}

function fail(what: string): never {
  throw new PrFactsError(`gh ${what} failed`);
}

function unexpected(what: string): never {
  throw new PrFactsError(`unexpected gh ${what} output`);
}

function json(result: GhResult, what: string): unknown {
  if (result.code !== 0) fail(what);
  try {
    return JSON.parse(result.stdout);
  } catch {
    return unexpected(what);
  }
}

function obj(v: unknown, what: string): Record<string, unknown> {
  if (!v || typeof v !== "object" || Array.isArray(v)) unexpected(what);
  return v as Record<string, unknown>;
}

function str(v: unknown, what: string): string {
  if (typeof v !== "string" || v === "") unexpected(what);
  return v;
}

function int(v: unknown, what: string): number {
  if (typeof v !== "number" || !Number.isSafeInteger(v) || v < 0) unexpected(what);
  return v;
}

function bool(v: unknown, what: string): boolean {
  if (typeof v !== "boolean") unexpected(what);
  return v;
}

interface Snapshot {
  repo: string;
  number: number;
  headSha: string;
  baseRef: string;
  isDraft: boolean;
  state: "OPEN" | "MERGED" | "CLOSED";
  additions: number;
  deletions: number;
  changedFiles: number;
  updatedAt: string;
}

const VIEW_FIELDS = "number,url,headRefOid,baseRefName,isDraft,state,additions,deletions,changedFiles,updatedAt";

async function snapshot(url: string, gh: GhRunner): Promise<Snapshot> {
  const view = obj(json(await gh(["pr", "view", url, "--json", VIEW_FIELDS]), "pr view"), "pr view");
  // Identity comes from GitHub's answer, not from the caller's string.
  const actual = parsePrUrl(str(view.url, "pr view"));
  if (int(view.number, "pr view") !== actual.number) unexpected("pr view");
  const state = view.state;
  if (state !== "OPEN" && state !== "MERGED" && state !== "CLOSED") unexpected("pr view");
  return {
    repo: actual.repo,
    number: actual.number,
    headSha: str(view.headRefOid, "pr view"),
    baseRef: str(view.baseRefName, "pr view"),
    isDraft: bool(view.isDraft, "pr view"),
    state,
    additions: int(view.additions, "pr view"),
    deletions: int(view.deletions, "pr view"),
    changedFiles: int(view.changedFiles, "pr view"),
    updatedAt: str(view.updatedAt, "pr view"),
  };
}

/**
 * Checks for the PR's head. The only accepted outcomes are a successful JSON
 * export, or gh's explicit "no checks reported" error. gh exits non-zero for
 * failing and pending checks in some versions; with JSON rows present that is
 * still not trusted: every other non-zero exit is an error.
 */
async function getChecks(url: string, gh: GhRunner): Promise<PrFacts["checks"]> {
  const r = await gh(["pr", "checks", url, "--json", "bucket"]);
  if (r.code !== 0) {
    if (r.stdout.trim() === "" && /no checks reported/i.test(r.stderr)) return { total: 0, passed: 0, failed: 0, pending: 0 };
    fail("pr checks");
  }
  let rows: unknown;
  try {
    rows = JSON.parse(r.stdout);
  } catch {
    return unexpected("pr checks");
  }
  if (!Array.isArray(rows)) unexpected("pr checks");
  const checks = { total: 0, passed: 0, failed: 0, pending: 0 };
  for (const row of rows) {
    checks.total++;
    // Unknown buckets count as pending so that anything unexpected blocks a merge.
    switch (str(obj(row, "pr checks").bucket, "pr checks")) {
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

/** All paths the PR changes, proven complete against GitHub's own changed-file count. */
async function getFiles(repo: string, n: number, changedFiles: number, gh: GhRunner): Promise<string[]> {
  const r = await gh(["api", "--hostname", HOST, "--paginate", "--slurp", `repos/${repo}/pulls/${n}/files?per_page=100`]);
  const pages = json(r, "api files");
  if (!Array.isArray(pages)) unexpected("api files");
  let received = 0;
  const files = new Set<string>();
  for (const page of pages) {
    if (!Array.isArray(page)) unexpected("api files");
    for (const f of page) {
      received++;
      const row = obj(f, "api files");
      files.add(str(row.filename, "api files"));
      if (row.status === "renamed") {
        // A renamed row without its old path would hide a protected source path.
        if (typeof row.previous_filename !== "string" || row.previous_filename === "") {
          throw new PrFactsError("renamed file has no previous path");
        }
      }
      // Moving a protected file away still changes it.
      if (row.previous_filename !== undefined) files.add(str(row.previous_filename, "api files"));
    }
  }
  if (received >= FILES_ENDPOINT_CAP) throw new PrFactsError("file list reached GitHub's 3000-file cap");
  if (received !== changedFiles) throw new PrFactsError("file list is incomplete");
  return [...files];
}

const REVIEW_QUERY = `query($owner:String!,$name:String!,$number:Int!,$cursor:String){
  repository(owner:$owner,name:$name){
    defaultBranchRef{name}
    pullRequest(number:$number){headRefOid baseRefName reviewThreads(first:100,after:$cursor){nodes{isResolved}pageInfo{hasNextPage endCursor}}}
  }
}`;

/** Default branch and unresolved threads. Each page is tagged with the head and base it was read at. */
async function getReviewInfo(
  repo: string, n: number, head: string, base: string, gh: GhRunner,
): Promise<{ defaultBranch: string; unresolved: number }> {
  const [owner, name] = repo.split("/");
  let cursor: string | undefined;
  let unresolved = 0;
  for (let page = 0; page < 50; page++) {
    const args = [
      "api", "graphql", "--hostname", HOST, "-f", `query=${REVIEW_QUERY}`,
      "-f", `owner=${owner}`, "-f", `name=${name}`, "-F", `number=${n}`,
    ];
    if (cursor) args.push("-f", `cursor=${cursor}`);
    const data = obj(obj(json(await gh(args), "api graphql"), "graphql").data, "graphql");
    const repository = obj(data.repository, "graphql");
    const defaultBranch = str(obj(repository.defaultBranchRef, "graphql").name, "graphql");
    const pr = obj(repository.pullRequest, "graphql");
    if (str(pr.headRefOid, "graphql") !== head || str(pr.baseRefName, "graphql") !== base) {
      throw new PrFactsError("pull request changed while its facts were being read");
    }
    const threads = obj(pr.reviewThreads, "graphql");
    if (!Array.isArray(threads.nodes)) unexpected("graphql");
    for (const t of threads.nodes) if (!bool(obj(t, "graphql").isResolved, "graphql")) unresolved++;
    const info = obj(threads.pageInfo, "graphql");
    if (!bool(info.hasNextPage, "graphql")) return { defaultBranch, unresolved };
    cursor = str(info.endCursor, "graphql");
  }
  throw new PrFactsError("too many review threads to count");
}

async function getDefaultBranch(repo: string, gh: GhRunner): Promise<string> {
  const r = obj(json(await gh(["api", "--hostname", HOST, `repos/${repo}`]), "api repo"), "api repo");
  return str(r.default_branch, "api repo");
}

function same(a: Snapshot, b: Snapshot): boolean {
  return (Object.keys(a) as (keyof Snapshot)[]).every((k) => a[k] === b[k]);
}

/**
 * Reads every fact in one window. The PR is read before and after; any
 * difference (head, base, draft, size, or any update at all, which covers a
 * head that moved away and came back) means the facts may belong to different
 * heads, so nothing is returned.
 */
export async function getPr(url: string, gh: GhRunner = defaultGh): Promise<PrFacts> {
  const wanted = parsePrUrl(url);
  const first = await snapshot(canonicalUrl(wanted), gh);
  if (first.number !== wanted.number) throw new PrFactsError("gh returned a different pull request");
  const selector = canonicalUrl(first);

  const checks = await getChecks(selector, gh);
  const files = await getFiles(first.repo, first.number, first.changedFiles, gh);
  const review = await getReviewInfo(first.repo, first.number, first.headSha, first.baseRef, gh);
  const second = await snapshot(selector, gh);
  if (!same(first, second)) throw new PrFactsError("pull request changed while its facts were being read");

  return {
    repo: first.repo,
    number: first.number,
    headSha: first.headSha,
    isDraft: first.isDraft,
    baseRef: first.baseRef,
    defaultBranch: review.defaultBranch,
    additions: first.additions,
    deletions: first.deletions,
    files,
    checks,
    unresolvedThreads: review.unresolved,
    state: first.state,
  };
}

/**
 * Last look just before merging. Returns what no longer matches the facts the
 * decision was made on; an empty list means it is safe to proceed.
 */
export async function revalidatePr(facts: PrFacts, gh: GhRunner = defaultGh): Promise<string[]> {
  const now = await snapshot(canonicalUrl(facts), gh);
  const defaultBranch = await getDefaultBranch(now.repo, gh);
  const changed: string[] = [];
  if (!samePr(now, facts)) changed.push("pull request identity changed");
  if (now.headSha !== facts.headSha) changed.push("head commit changed before merge");
  if (now.baseRef !== facts.baseRef) changed.push("base branch changed before merge");
  if (defaultBranch !== facts.defaultBranch) changed.push("default branch changed before merge");
  if (now.baseRef !== defaultBranch) changed.push("base is no longer the default branch");
  if (now.isDraft) changed.push("pull request is a draft");
  if (now.state !== "OPEN") changed.push(`pull request is ${now.state}, not OPEN`);
  return changed;
}

/** The only code path that merges. Pinned to the head SHA that was judged, on github.com. */
export async function mergePr(
  facts: PrFacts,
  method: ProjectPolicy["merge_method"],
  gh: GhRunner = defaultGh,
): Promise<void> {
  const r = await gh([
    "pr", "merge", String(facts.number),
    "--repo", `${HOST}/${facts.repo}`,
    `--${method}`,
    "--match-head-commit", facts.headSha,
    "--delete-branch",
  ]);
  if (r.code !== 0) throw new Error("gh pr merge failed");
}

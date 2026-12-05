import type { ProjectPolicy } from "../core/types";

export interface GhResult { code: number; stdout: string; stderr: string }
/** Runs `gh <args>`. Injected so tests never touch GitHub. */
export type GhRunner = (args: string[]) => Promise<GhResult>;

export interface PrFacts {
  repo: string;
  number: number;
  headSha: string;
  /** The base branch's commit the PR was judged against. */
  baseSha: string;
  isDraft: boolean;
  baseRef: string;
  defaultBranch: string;
  additions: number;
  deletions: number;
  /** Every path between the base and head commits, including the previous name of a renamed file. */
  files: string[];
  /** False when the file list or size cannot be proven complete (cap, or counts that do not reconcile). */
  filesComplete: boolean;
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

interface Meta {
  repo: string;
  number: number;
  headSha: string;
  baseSha: string;
  baseRef: string;
  defaultBranch: string;
  isDraft: boolean;
  state: "OPEN" | "MERGED" | "CLOSED";
  additions: number;
  deletions: number;
  changedFiles: number;
}

const phOrchCache = new WeakMap<GhRunner, Map<string, Promise<boolean>>>();

export async function isPhOrchRepo({ repo, defaultBranch }: Pick<Meta, "repo" | "defaultBranch">, gh: GhRunner): Promise<boolean> {
  const cache = phOrchCache.get(gh) ?? new Map<string, Promise<boolean>>();
  phOrchCache.set(gh, cache);
  const key = `${repo.toLowerCase()}@${defaultBranch}`;
  const cached = cache.get(key);
  if (cached) return cached;
  const read = (async () => {
    const path = `repos/${repo}/contents/.ph-orch.json?ref=${encodeURIComponent(`refs/heads/${defaultBranch}`)}`;
    const result = await gh(["api", "--hostname", HOST, "--method", "GET", "--include", path]);
    const status = /^HTTP\/\d(?:\.\d+)? (\d{3})\b/.exec(result.stdout)?.[1];
    if (result.code === 0 && status === "200") return true;
    if (result.code === 1 && status === "404") return false;
    throw new PrFactsError(`could not check .ph-orch.json on the default branch${status ? ` (HTTP ${status})` : ""}`);
  })().catch((error) => {
    cache.delete(key);
    throw error;
  });
  cache.set(key, read);
  return read;
}

const META_QUERY = `query($owner:String!,$name:String!,$number:Int!){
  repository(owner:$owner,name:$name){
    defaultBranchRef{name}
    pullRequest(number:$number){number url state isDraft headRefOid baseRefOid baseRefName additions deletions changedFiles}
  }
}`;

/**
 * PR metadata and the repository's default branch in ONE request, so the two
 * cannot disagree with each other.
 */
async function fetchMeta(repo: string, number: number, gh: GhRunner): Promise<Meta> {
  const [owner, name] = repo.split("/");
  const args = [
    "api", "graphql", "--hostname", HOST, "-f", `query=${META_QUERY}`,
    "-f", `owner=${owner}`, "-f", `name=${name}`, "-F", `number=${number}`,
  ];
  const data = obj(obj(json(await gh(args), "api graphql"), "graphql").data, "graphql");
  const repository = obj(data.repository, "graphql");
  const pr = obj(repository.pullRequest, "graphql");
  // Identity comes from GitHub's answer, not from the caller's string.
  const actual = parsePrUrl(str(pr.url, "graphql"));
  if (int(pr.number, "graphql") !== actual.number) unexpected("graphql");
  const state = pr.state;
  if (state !== "OPEN" && state !== "MERGED" && state !== "CLOSED") unexpected("graphql");
  return {
    repo: actual.repo,
    number: actual.number,
    headSha: str(pr.headRefOid, "graphql"),
    baseSha: str(pr.baseRefOid, "graphql"),
    baseRef: str(pr.baseRefName, "graphql"),
    defaultBranch: str(obj(repository.defaultBranchRef, "graphql").name, "graphql"),
    isDraft: bool(pr.isDraft, "graphql"),
    state,
    additions: int(pr.additions, "graphql"),
    deletions: int(pr.deletions, "graphql"),
    changedFiles: int(pr.changedFiles, "graphql"),
  };
}

type Slurped = Record<string, unknown>[];

async function pages(args: string[], what: string, gh: GhRunner): Promise<Slurped> {
  const list = json(await gh(["api", "--hostname", HOST, "--paginate", "--slurp", ...args]), what);
  if (!Array.isArray(list)) unexpected(what);
  return list.map((page) => obj(page, what));
}

/** Rows plus the `total_count` every page must agree on. A validated empty result is `total_count: 0`. */
function counted(list: Slurped, key: string, what: string): Record<string, unknown>[] {
  const rows: Record<string, unknown>[] = [];
  let total: number | undefined;
  for (const page of list) {
    const t = int(page.total_count, what);
    if (total !== undefined && total !== t) unexpected(what);
    total = t;
    if (!Array.isArray(page[key])) unexpected(what);
    for (const row of page[key] as unknown[]) rows.push(obj(row, what));
  }
  if (total === undefined || rows.length !== total) throw new PrFactsError(`${what} are incomplete`);
  return rows;
}

/**
 * Check runs and legacy commit statuses for one exact commit. The commit is in
 * the request path, and every row must say it belongs to that commit. The
 * count is runs plus statuses; zero comes only from validated empty results.
 */
async function getChecks(repo: string, sha: string, gh: GhRunner): Promise<PrFacts["checks"]> {
  const checks = { total: 0, passed: 0, failed: 0, pending: 0 };
  const runs = counted(await pages([`repos/${repo}/commits/${sha}/check-runs?per_page=100`], "check runs", gh), "check_runs", "check runs");
  for (const run of runs) {
    if (str(run.head_sha, "check runs") !== sha) throw new PrFactsError("check run belongs to a different commit");
    checks.total++;
    const status = str(run.status, "check runs");
    if (status !== "completed") {
      checks.pending++;
      continue;
    }
    switch (run.conclusion) {
      case "success":
      case "neutral":
      case "skipped":
        checks.passed++;
        break;
      case null:
      case undefined:
        checks.pending++; // completed without a conclusion: not proven
        break;
      default:
        checks.failed++; // failure, cancelled, timed_out, action_required, stale, anything new
    }
  }
  const combined = await pages([`repos/${repo}/commits/${sha}/status?per_page=100`], "commit statuses", gh);
  for (const page of combined) if (str(page.sha, "commit statuses") !== sha) throw new PrFactsError("commit status belongs to a different commit");
  for (const status of counted(combined, "statuses", "commit statuses")) {
    checks.total++;
    switch (str(status.state, "commit statuses")) {
      case "success":
        checks.passed++;
        break;
      case "pending":
        checks.pending++;
        break;
      default:
        checks.failed++; // failure, error, anything new
    }
  }
  return checks;
}

/**
 * Changed paths and size for the exact base and head commits. `compare
 * base...head` is the PR's merge-base diff. Incomplete evidence is reported, not
 * thrown: auto mode refuses on it, human mode does not use paths or size.
 */
async function getDiff(meta: Meta, gh: GhRunner): Promise<Pick<PrFacts, "files" | "additions" | "deletions" | "filesComplete">> {
  const list = await pages([`repos/${meta.repo}/compare/${meta.baseSha}...${meta.headSha}?per_page=100`], "compare", gh);
  const files = new Set<string>();
  let received = 0, additions = 0, deletions = 0;
  let complete = list.length > 0;
  for (const page of list) {
    if (!Array.isArray(page.files)) {
      complete = false;
      continue;
    }
    for (const f of page.files as unknown[]) {
      received++;
      const row = obj(f, "compare");
      files.add(str(row.filename, "compare"));
      additions += int(row.additions, "compare");
      deletions += int(row.deletions, "compare");
      if (row.previous_filename !== undefined && row.previous_filename !== "") files.add(str(row.previous_filename, "compare"));
      // A renamed row without its old path would hide a protected source path.
      else if (row.status === "renamed") complete = false;
    }
  }
  if (received >= FILES_ENDPOINT_CAP) complete = false;
  if (received !== meta.changedFiles || additions !== meta.additions || deletions !== meta.deletions) complete = false;
  return { files: [...files], additions, deletions, filesComplete: complete };
}

const REVIEW_QUERY = `query($owner:String!,$name:String!,$number:Int!,$cursor:String){
  repository(owner:$owner,name:$name){
    pullRequest(number:$number){headRefOid baseRefOid baseRefName reviewThreads(first:100,after:$cursor){nodes{isResolved}pageInfo{hasNextPage endCursor}}}
  }
}`;

/** Unresolved threads. Each page is tagged with the head and base it was read at. */
async function getUnresolved(meta: Pick<Meta, "repo" | "number" | "headSha" | "baseSha" | "baseRef">, gh: GhRunner): Promise<number> {
  const [owner, name] = meta.repo.split("/");
  let cursor: string | undefined;
  let unresolved = 0;
  for (let page = 0; page < 50; page++) {
    const args = [
      "api", "graphql", "--hostname", HOST, "-f", `query=${REVIEW_QUERY}`,
      "-f", `owner=${owner}`, "-f", `name=${name}`, "-F", `number=${meta.number}`,
    ];
    if (cursor) args.push("-f", `cursor=${cursor}`);
    const data = obj(obj(json(await gh(args), "api graphql"), "graphql").data, "graphql");
    const pr = obj(obj(data.repository, "graphql").pullRequest, "graphql");
    if (
      str(pr.headRefOid, "graphql") !== meta.headSha || str(pr.baseRefOid, "graphql") !== meta.baseSha ||
      str(pr.baseRefName, "graphql") !== meta.baseRef
    ) {
      throw new PrFactsError("pull request changed while its facts were being read");
    }
    const threads = obj(pr.reviewThreads, "graphql");
    if (!Array.isArray(threads.nodes)) unexpected("graphql");
    for (const t of threads.nodes) if (!bool(obj(t, "graphql").isResolved, "graphql")) unresolved++;
    const info = obj(threads.pageInfo, "graphql");
    if (!bool(info.hasNextPage, "graphql")) return unresolved;
    cursor = str(info.endCursor, "graphql");
  }
  throw new PrFactsError("too many review threads to count");
}

export async function getPrMeta(url: string, gh: GhRunner = defaultGh): Promise<Meta> {
  const wanted = parsePrUrl(url);
  const meta = await fetchMeta(wanted.repo, wanted.number, gh);
  if (!samePr(meta, wanted)) throw new PrFactsError("gh returned a different pull request");
  return meta;
}

export async function getPr(url: string, gh: GhRunner = defaultGh): Promise<PrFacts> {
  return getPrFacts(await getPrMeta(url, gh), gh);
}

/**
 * Reads the facts for one head and base. Checks and the diff are addressed by
 * commit SHA, and review-thread pages are tagged with head and base, so no fact
 * can belong to a different commit than the one in `headSha`.
 */
export async function getPrFacts(meta: Meta, gh: GhRunner): Promise<PrFacts> {
  const checks = await getChecks(meta.repo, meta.headSha, gh);
  const diff = await getDiff(meta, gh);
  const unresolvedThreads = await getUnresolved(meta, gh);
  return {
    repo: meta.repo,
    number: meta.number,
    headSha: meta.headSha,
    baseSha: meta.baseSha,
    isDraft: meta.isDraft,
    baseRef: meta.baseRef,
    defaultBranch: meta.defaultBranch,
    ...diff,
    checks,
    unresolvedThreads,
    state: meta.state,
  };
}

/**
 * Last look just before merging: PR metadata and default branch in one request,
 * compared with what the decision was made on. Returns what no longer matches;
 * an empty list means it is safe to proceed.
 */
export async function revalidatePr(facts: PrFacts, gh: GhRunner = defaultGh): Promise<string[]> {
  const now = await fetchMeta(facts.repo, facts.number, gh);
  const changed: string[] = [];
  if (!samePr(now, facts)) changed.push("pull request identity changed");
  if (now.headSha !== facts.headSha) changed.push("head commit changed before merge");
  if (now.baseSha !== facts.baseSha) changed.push("base commit changed before merge");
  if (now.baseRef !== facts.baseRef) changed.push("base branch changed before merge");
  if (now.defaultBranch !== facts.defaultBranch) changed.push("default branch changed before merge");
  if (now.baseRef !== now.defaultBranch) changed.push("base is no longer the default branch");
  if (now.isDraft) changed.push("pull request is a draft");
  if (now.state !== "OPEN") changed.push(`pull request is ${now.state}, not OPEN`);
  return changed;
}

/**
 * Re-reads what can change without moving the head: check runs and statuses for
 * the same head commit and, when `threads` is set, unresolved review threads.
 * Called inside the state lock, right before the merge.
 */
export async function refreshMutable(
  facts: PrFacts, opts: { threads: boolean }, gh: GhRunner = defaultGh,
): Promise<{ checks: PrFacts["checks"]; unresolvedThreads: number }> {
  const checks = await getChecks(facts.repo, facts.headSha, gh);
  const unresolvedThreads = opts.threads
    ? await getUnresolved({ repo: facts.repo, number: facts.number, headSha: facts.headSha, baseSha: facts.baseSha, baseRef: facts.baseRef }, gh)
    : facts.unresolvedThreads;
  return { checks, unresolvedThreads };
}

export interface MergeReadback {
  state: "OPEN" | "MERGED" | "CLOSED";
  baseRef: string;
}

/** What GitHub says about the PR now. Read after every merge attempt, whatever the CLI's exit code. */
export async function readOutcome(facts: PrFacts, gh: GhRunner = defaultGh): Promise<MergeReadback> {
  const m = await fetchMeta(facts.repo, facts.number, gh);
  if (!samePr(m, facts)) throw new PrFactsError("gh returned a different pull request");
  return { state: m.state, baseRef: m.baseRef };
}

/**
 * The only code path that merges. Pinned to the head SHA that was judged, on github.com.
 * It does only the merge (no branch deletion), and never throws on a failed run: the
 * caller must read the PR back, because the CLI's exit code does not say what happened.
 *
 * Residual race, accepted: GitHub's merge pins only the head. A retarget of the
 * PR in the instant between the final revalidation and this call cannot be
 * excluded. The read-back after the call raises an alarm if the PR landed on a
 * base other than the default branch it decided on.
 */
export async function mergePr(
  facts: PrFacts,
  method: ProjectPolicy["merge_method"],
  gh: GhRunner = defaultGh,
): Promise<{ exitOk: boolean }> {
  try {
    const r = await gh([
      "pr", "merge", String(facts.number),
      "--repo", `${HOST}/${facts.repo}`,
      `--${method}`,
      "--match-head-commit", facts.headSha,
    ]);
    return { exitOk: r.code === 0 };
  } catch {
    return { exitOk: false };
  }
}

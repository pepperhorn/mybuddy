import { readFileSync } from "node:fs";
import { parseDocument } from "yaml";
import { z } from "zod";
import type { Policy, ProjectPolicy, State } from "./types";

const policyPath = new URL("../../policy.yaml", import.meta.url);
const mode = z.enum(["off", "ask", "auto"]);
const nonempty = z.string().min(1);
const clockTime = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/, "Expected HH:MM");
const zone = nonempty.refine((timeZone) => {
  try {
    new Intl.DateTimeFormat("en", { timeZone });
    return true;
  } catch {
    return false;
  }
}, "Expected a valid time zone");

const project = z.strictObject({
  answer_questions: mode,
  approve_work: mode,
  merge: mode,
  merge_max_lines: z.int().nonnegative(),
  merge_method: z.enum(["squash", "merge", "rebase"]),
  merge_deploys_prod: z.boolean(),
  deny_paths: z.array(nonempty),
  auto_cap: z.int().nonnegative(),
  repo: z.string().regex(/^[\w.-]+\/[\w.-]+$/, "Expected owner/name").optional(),
});

const defaultProject: ProjectPolicy = {
  answer_questions: "auto",
  approve_work: "auto",
  merge: "auto",
  merge_max_lines: 100,
  merge_method: "squash",
  merge_deploys_prod: false,
  deny_paths: [
    ".github/workflows/**",
    "**/migrations/**",
    "**/.env*",
    "**/*secret*",
    "**/Dockerfile*",
    "**/docker-compose*.yml",
    "**/coolify*",
  ],
  auto_cap: 3,
};

const schema = z.strictObject({
  dry_run: z.boolean().default(true),
  sweep_interval_minutes: z.int().positive().default(10),
  reminder_hours: z.number().positive().default(4),
  digest_times: z.array(clockTime).default(["09:00", "17:00"]),
  quiet_hours: z.strictObject({ start: clockTime, end: clockTime, tz: zone }).optional(),
  ignore_projects: z.array(nonempty).default([]),
  defaults: project.partial().default({}),
  projects: z.record(nonempty, project.partial()).default({}),
});

export class PolicyError extends Error {
  constructor(readonly field: string, message: string) {
    super(`Policy field "${field}": ${message}`);
    this.name = "PolicyError";
  }
}

function requireNonAutoProdMerge(policy: ProjectPolicy, prefix: string): void {
  if (policy.merge_deploys_prod && policy.merge === "auto") {
    throw new PolicyError(`${prefix}.merge`, "Expected ask or off when merge_deploys_prod is true");
  }
}

export function loadPolicy(path?: string): Policy {
  let contents: string;
  try {
    contents = readFileSync(path ?? policyPath, "utf8");
  } catch {
    throw new PolicyError("policy.yaml", "Unable to read the policy file");
  }

  let raw: unknown;
  try {
    const doc = parseDocument(contents);
    if (doc.errors.length > 0) throw doc.errors[0];
    raw = doc.toJS();
  } catch {
    throw new PolicyError("policy.yaml", "Invalid YAML");
  }

  const result = schema.safeParse(raw);
  if (!result.success) {
    const issue = result.error.issues[0]!;
    if (issue.code === "unrecognized_keys") {
      throw new PolicyError([...issue.path, issue.keys[0]].join("."), "Unknown field");
    }
    throw new PolicyError(issue.path.join(".") || "policy.yaml", "Invalid value");
  }

  const policy: Policy = {
    ...result.data,
    defaults: { ...defaultProject, deny_paths: [...defaultProject.deny_paths], ...result.data.defaults },
  };
  requireNonAutoProdMerge(policy.defaults, "defaults");
  const repos = new Set<string>();
  for (const [name, override] of Object.entries(policy.projects)) {
    if (override.merge_deploys_prod && !override.repo) {
      throw new PolicyError(`projects.${name}.repo`, "Required when merge_deploys_prod is true");
    }
    requireNonAutoProdMerge(resolveProject(policy, { project: name }), `projects.${name}`);
    if (override.repo) {
      const repo = override.repo.toLowerCase();
      if (repos.has(repo)) throw new PolicyError(`projects.${name}.repo`, "Duplicate repository");
      repos.add(repo);
    }
  }
  return policy;
}

export function resolveProject(p: Policy, key: { project?: string; repo?: string }): ProjectPolicy {
  let override: Partial<ProjectPolicy> | undefined;
  if (key.repo !== undefined) {
    const repo = key.repo.toLowerCase();
    // Repo-scoped decisions use only the override bound to that repository.
    override = Object.values(p.projects).find((candidate) => candidate.repo?.toLowerCase() === repo);
  } else if (key.project && Object.hasOwn(p.projects, key.project)) {
    override = p.projects[key.project];
  }
  if (!override) return { ...p.defaults, deny_paths: [...p.defaults.deny_paths] };
  return {
    ...p.defaults,
    ...override,
    deny_paths: [...new Set([...p.defaults.deny_paths, ...(override.deny_paths ?? [])])],
  };
}

export function isDryRun(p: Policy, s: State): boolean {
  return s.dryRunOverride ?? p.dry_run;
}

export function inQuietHours(p: Policy, now: Date): boolean {
  if (!p.quiet_hours) return false;
  const { start, end, tz } = p.quiet_hours;
  const current = new Intl.DateTimeFormat("en-GB", {
    timeZone: tz, hourCycle: "h23", hour: "2-digit", minute: "2-digit",
  }).format(now);

  return start <= end ? start <= current && current < end : current >= start || current < end;
}

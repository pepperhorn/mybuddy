import { parseArgs } from "node:util";
import type { CommandResult } from "../cli";
import { audit } from "../core/audit";
import type { AuditEntry } from "../core/types";

function outcome(value: string | undefined): AuditEntry["outcome"] {
  switch (value) {
    case "done":
    case "would":
    case "refused":
    case "asked":
    case "error":
      return value;
    default:
      throw new Error("Expected --outcome done|would|refused|asked|error");
  }
}

export async function run(args: string[]): Promise<CommandResult> {
  const { values, tokens } = parseArgs({
    args,
    tokens: true,
    options: {
      thread: { type: "string" },
      project: { type: "string" },
      saw: { type: "string" },
      did: { type: "string" },
      rule: { type: "string" },
      outcome: { type: "string" },
    },
  });
  const seen = new Set<string>();
  for (const token of tokens) {
    if (token.kind !== "option") continue;
    if (seen.has(token.name)) throw new Error(`Duplicate --${token.name}`);
    if (!token.value) throw new Error(`Expected a value for --${token.name}`);
    seen.add(token.name);
  }

  const { thread, project, saw, did, rule } = values;
  if (!saw || !did || !rule) throw new Error("Required options: --saw, --did, --rule, --outcome");
  // The generic writer always assigns agent provenance.
  const entry = await audit({ threadId: thread, project, saw, did, rule, outcome: outcome(values.outcome) });
  return { exit: 0, out: entry };
}

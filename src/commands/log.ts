import type { CommandResult } from "../cli";
import { audit } from "../core/audit";
import type { AuditEntry } from "../core/types";
import { parseFlags } from "../gate/args";

function outcome(value: string | undefined): AuditEntry["outcome"] {
  switch (value) {
    case "done":
    case "would":
    case "refused":
    case "asked":
    case "error":
      return value;
    default:
      throw new Error("Usage: Expected --outcome done|would|refused|asked|error");
  }
}

export async function run(args: string[]): Promise<CommandResult> {
  const { thread, project, saw, did, rule, outcome: outcomeFlag } = parseFlags(args, {
    thread: "string",
    project: "string",
    saw: "string",
    did: "string",
    rule: "string",
    outcome: "string",
  });
  if (!saw || !did || !rule) throw new Error("Usage: Required options: --saw, --did, --rule, --outcome");
  // The generic writer always assigns agent provenance.
  const entry = await audit({ threadId: thread, project, saw, did, rule, outcome: outcome(outcomeFlag) });
  return { exit: 0, out: entry };
}

import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { CommandResult } from "../cli";
import { runGate, type GateDeps } from "../commands/gate";
import { verifyAlertCode } from "../core/alerts";
import { readState } from "../core/state";
import type { Alert } from "../core/types";
import { defaultGh } from "../github/pr";

type Gate = (args: string[], deps: GateDeps) => Promise<CommandResult>;
export type InboundGateDeps = GateDeps & { gate?: Gate };

export async function applyGate(alert: Alert, code: string, deps: InboundGateDeps, approvalText?: string) {
  const action = alert.action;
  if (action.type === "none") throw new Error("No gate for this alert");
  const dir = await mkdtemp(join(tmpdir(), "mybuddy-proof-"));
  let stale = false;
  try {
    const codeFile = join(dir, "code");
    await writeFile(codeFile, code, { mode: 0o600, flag: "wx" });
    const proof = ["--alert", alert.id, "--code-file", codeFile];
    const args = action.type === "merge"
      ? ["merge", "--pr", action.prUrl, "--project", alert.project, "--thread", alert.threadId, ...proof]
      : [action.type, "--thread", alert.threadId, "--project", alert.project,
        "--summary", `Owner decision on alert #${alert.id}`, "--human", ...proof];
    const gh = deps.gh ?? defaultGh;
    const result = await (deps.gate ?? runGate)(args, {
      policyPath: deps.policyPath,
      decisionText: action.type === "answer" ? alert.recommendation : approvalText,
      gh: async (argv) => {
        if (action.type === "merge" && argv[0] === "pr" && argv[1] === "merge") {
          // The merge gate holds state.lock here. Read the committed snapshot
          // without taking another lock. If proof was superseded during GitHub
          // reads, the gate may have fallen back to its automatic path.
          const state = await readState();
          const headFlag = argv.indexOf("--match-head-commit");
          stale = !verifyAlertCode(state, alert.id, code) ||
            headFlag === -1 || argv[headFlag + 1] !== action.headSha;
          if (stale) throw new Error("Merge approval is no longer current");
        }
        return gh(argv);
      },
    });
    return { ...result, stale };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

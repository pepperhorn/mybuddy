import type { CommandResult } from "../cli";
import { readState, withState } from "../core/state";

export async function run([action, ...args]: string[]): Promise<CommandResult> {
  switch (action) {
    case "status":
      if (args.length !== 0) throw new Error("Usage: state status");
      return { exit: 0, out: await readState() };
    case "pause":
      if (args.length !== 0) throw new Error(`Usage: state ${action}`);
      return withState((s) => {
        s.paused = true;
        return { exit: 0, out: { paused: s.paused } };
      });
    case "dryrun":
      if (args.length !== 1 || args[0] !== "on") {
        throw new Error("Usage: state dryrun on");
      }
      return withState((s) => {
        s.dryRunOverride = true;
        return { exit: 0, out: { dryRunOverride: s.dryRunOverride } };
      });
    case "set-position": {
      const [threadId, rawPosition] = args;
      const lastPosition = Number(rawPosition);
      if (args.length !== 2 || !threadId || !/^\d+$/.test(rawPosition) || !Number.isSafeInteger(lastPosition)) {
        throw new Error("Usage: state set-position <thread> <non-negative integer>");
      }
      return withState((s) => {
        const thread = s.threads[threadId];
        if (!thread || lastPosition > (thread.reconciledPosition ?? thread.lastPosition)) {
          return { exit: 2, out: { reason: "Position has not been reconciled", threadId } };
        }
        thread.lastPosition = Math.max(thread.lastPosition, lastPosition);
        return { exit: 0, out: { threadId, lastPosition: thread.lastPosition } };
      });
    }
    default:
      throw new Error("Unknown state command");
  }
}

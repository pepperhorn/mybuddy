import type { CommandResult } from "../cli";
import { threadState } from "../core/counter";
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
        threadState(s, threadId).lastPosition = lastPosition;
        return { exit: 0, out: { threadId, lastPosition } };
      });
    }
    default:
      throw new Error("Unknown state command");
  }
}

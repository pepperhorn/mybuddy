import type { CommandResult } from "../cli";
import { humanSpoke, threadState } from "../core/counter";
import { readState, withState } from "../core/state";

export async function run([action, ...args]: string[]): Promise<CommandResult> {
  switch (action) {
    case "status":
      if (args.length !== 0) throw new Error("Usage: state status");
      return { exit: 0, out: await readState() };
    case "pause":
    case "resume":
      if (args.length !== 0) throw new Error(`Usage: state ${action}`);
      return withState((s) => {
        s.paused = action === "pause";
        return { exit: 0, out: { paused: s.paused } };
      });
    case "dryrun":
      if (args.length !== 1 || (args[0] !== "on" && args[0] !== "off")) {
        throw new Error("Usage: state dryrun on|off");
      }
      return withState((s) => {
        s.dryRunOverride = args[0] === "on";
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
    case "human-spoke": {
      const [threadId] = args;
      if (args.length !== 1 || !threadId) throw new Error("Usage: state human-spoke <thread>");
      return withState((s) => {
        humanSpoke(s, threadId, new Date().toISOString());
        return { exit: 0, out: { threadId, ...s.threads[threadId] } };
      });
    }
    default:
      throw new Error("Unknown state command");
  }
}

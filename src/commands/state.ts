import type { CommandResult } from "../cli";
import { readState, withState } from "../core/state";

function parsePosition(raw: string | undefined): number | undefined {
  if (raw === undefined || !/^\d+$/.test(raw)) return undefined;
  const position = Number(raw);
  return Number.isSafeInteger(position) ? position : undefined;
}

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
    case "check-position": {
      const [threadId, rawPosition] = args;
      const latest = parsePosition(rawPosition);
      if (args.length !== 2 || !threadId || (rawPosition !== "none" && latest === undefined)) {
        throw new Error("Usage: state check-position <thread> <latest|none>");
      }
      const saved = (await readState()).threads[threadId]?.lastPosition;
      if (latest === undefined || (saved !== undefined && latest < saved)) {
        return { exit: 0, out: { status: "inconsistent" } };
      }
      if (saved === undefined) return { exit: 0, out: { status: "new" } };
      return { exit: 0, out: { status: latest === saved ? "unchanged" : "changed" } };
    }
    case "set-position": {
      const [threadId, rawPosition] = args;
      const lastPosition = parsePosition(rawPosition);
      if (args.length !== 2 || !threadId || lastPosition === undefined) {
        throw new Error("Usage: state set-position <thread> <non-negative integer>");
      }
      return withState((s) => {
        const thread = s.threads[threadId];
        if (!thread || lastPosition > (thread.reconciledPosition ?? thread.lastPosition ?? -1)) {
          return { exit: 2, out: { reason: "Position has not been reconciled", threadId } };
        }
        thread.lastPosition = Math.max(thread.lastPosition ?? -1, lastPosition);
        return { exit: 0, out: { threadId, lastPosition: thread.lastPosition } };
      });
    }
    default:
      throw new Error("Unknown state command");
  }
}

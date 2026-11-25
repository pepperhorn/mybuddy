import type { CommandResult } from "../cli";
import { readState, withState } from "../core/state";
import { statusThread } from "../telegram/parse";

function parsePosition(raw: string | undefined): number | undefined {
  if (raw === undefined || !/^\d+$/.test(raw)) return undefined;
  const position = Number(raw);
  return Number.isSafeInteger(position) ? position : undefined;
}

export async function run([action, ...args]: string[]): Promise<CommandResult> {
  switch (action) {
    case "status": {
      if (args.length !== 0) throw new Error("Usage: state status");
      const { paused, dryRunOverride, threads, alerts, heldAlerts } = await readState();
      const openAlerts = Object.values(alerts)
        .filter((a) => a.status !== "resolved" && a.threadId !== statusThread)
        .map(({ id, threadId, kind, action, sentAt }) => ({
          id, threadId, kind, sentAt,
          action: action.type,
          ...(action.type === "merge" && { prUrl: action.prUrl, headSha: action.headSha }),
          ...(action.type === "answer" && { requestId: action.requestId }),
        }));
      return { exit: 0, out: { paused, dryRunOverride, threads, heldAlerts, openAlerts } };
    }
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
      const thread = (await readState()).threads[threadId];
      const lastPosition = thread?.lastPosition ?? null;
      const reconciledPosition = thread?.reconciledPosition ?? null;
      const positions = { lastPosition, reconciledPosition };
      if (latest === undefined) {
        return { exit: 0, out: { status: thread ? "inconsistent" : "empty", ...positions } };
      }
      if (latest < Math.max(lastPosition ?? -1, reconciledPosition ?? -1)) {
        return { exit: 0, out: { status: "inconsistent", ...positions } };
      }
      if (lastPosition === null) return { exit: 0, out: { status: "new", ...positions } };
      return { exit: 0, out: { status: latest === lastPosition ? "unchanged" : "changed", ...positions } };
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

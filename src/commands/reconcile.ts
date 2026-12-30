import type { CommandResult } from "../cli";
import { parseFlags, required } from "../gate/args";
import { parseMarkers, reconcile, skipReconciliation } from "../gate/reconcile";
import { sendMessage, type SendMessage } from "../telegram/client";

export async function run(args: string[], send: SendMessage = sendMessage): Promise<CommandResult> {
  const flags = parseFlags(args, { thread: "string", markers: "string", position: "string", "skip-to": "string" }, ["markers"]);
  const usage = "reconcile --thread <id> (--markers <id,id,…> --position <n> | --skip-to <n>)";
  required(flags, ["thread"], usage);
  const skip = flags["skip-to"] !== undefined;
  if (skip ? flags.markers !== undefined || flags.position !== undefined : flags.markers === undefined || flags.position === undefined) {
    throw new Error(`Usage: ${usage}`);
  }
  const rawPosition = (skip ? flags["skip-to"] : flags.position)!;
  const position = Number(rawPosition);
  if (!/^\d+$/.test(rawPosition) || !Number.isSafeInteger(position)) throw new Error("Usage: Expected a non-negative integer position");
  if (skip) return skipReconciliation(flags.thread!, position);

  const result = await reconcile(flags.thread!, parseMarkers(flags.markers!), position);
  if (result.exit === 2) {
    await send("Urgent: Mybuddy paused after finding an invalid or reused thread action marker. Check the reconciliation entry in the audit log.");
  }
  return result;
}

import type { CommandResult } from "../cli";
import { parseFlags, required } from "../gate/args";
import { parseMarkers, reconcile } from "../gate/reconcile";
import { sendMessage, type SendMessage } from "../telegram/client";

export async function run(args: string[], send: SendMessage = sendMessage): Promise<CommandResult> {
  const flags = parseFlags(args, { thread: "string", markers: "string" }, ["markers"]);
  required(flags, ["thread", "markers"], "reconcile --thread <id> --markers <id,id,…>");
  const result = await reconcile(flags.thread!, parseMarkers(flags.markers!));
  if (result.exit === 2) {
    await send("Urgent: Mybuddy paused after finding an invalid or reused thread action marker. Check the reconciliation entry in the audit log.");
  }
  return result;
}

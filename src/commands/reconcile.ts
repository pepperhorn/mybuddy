import type { CommandResult } from "../cli";
import { parseFlags, required } from "../gate/args";
import { parseMarkers, reconcile } from "../gate/reconcile";
import { sendMessage, type SendMessage } from "../telegram/client";

export async function run(args: string[], send: SendMessage = sendMessage): Promise<CommandResult> {
  const flags = parseFlags(args, { thread: "string", markers: "string", position: "string" }, ["markers"]);
  const usage = "reconcile --thread <id> --markers <id,id,…> --position <non-negative integer>";
  required(flags, ["thread", "markers", "position"], usage);
  const position = Number(flags.position);
  if (!/^\d+$/.test(flags.position!) || !Number.isSafeInteger(position)) throw new Error(`Usage: ${usage}`);
  const result = await reconcile(flags.thread!, parseMarkers(flags.markers!), position);
  if (result.exit === 2) {
    await send("Urgent: Mybuddy paused after finding an invalid or reused thread action marker. Check the reconciliation entry in the audit log.");
  }
  return result;
}

import type { CommandResult } from "../cli";
import { parseFlags, required } from "../gate/args";
import { parseMarkers, reconcile } from "../gate/reconcile";

export async function run(args: string[]): Promise<CommandResult> {
  const flags = parseFlags(args, { thread: "string", markers: "string" }, ["markers"]);
  required(flags, ["thread", "markers"], "reconcile --thread <id> --markers <id,id,…>");
  return reconcile(flags.thread!, parseMarkers(flags.markers!));
}

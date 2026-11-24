// Allow named payload interfaces and inline object literals while reserving exit.
type CommandOutput = object & { exit?: never } & (Object | Record<string, unknown>);
export type CommandResult = { exit: 0 | 1 | 2; out: CommandOutput };
type Command = { run(args: string[]): Promise<CommandResult> };

export async function main([name, ...args]: string[]): Promise<void> {
  let result: CommandResult;
  let json: string;
  try {
    if (!name || !/^[a-z][a-z0-9-]*$/.test(name)) throw new Error("Unknown command");
    const path = new URL(`./commands/${name}.ts`, import.meta.url);
    if (!(await Bun.file(path).exists())) throw new Error("Unknown command");
    const command: Command = await import(path.href);
    result = await command.run(args);
    if (Object.hasOwn(result.out, "exit")) throw new Error("Command output uses reserved field: exit");
    json = JSON.stringify({ ...result.out, exit: result.exit });
  } catch (error) {
    result = { exit: 1, out: { error: error instanceof Error ? error.message : "Command failed" } };
    json = JSON.stringify({ ...result.out, exit: result.exit });
  }
  console.log(json);
  process.exitCode = result.exit;
}

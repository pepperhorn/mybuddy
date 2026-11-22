export type CommandResult = { exit: 0 | 1 | 2; out: object };
type Command = { run(args: string[]): Promise<CommandResult> };

export async function main([name, ...args]: string[]): Promise<void> {
  try {
    if (!name || !/^[a-z][a-z0-9-]*$/.test(name)) throw new Error("Unknown command");
    const path = new URL(`./commands/${name}.ts`, import.meta.url);
    if (!(await Bun.file(path).exists())) throw new Error("Unknown command");
    const command: Command = await import(path.href);
    const result = await command.run(args);
    console.log(JSON.stringify(result.out));
    process.exitCode = result.exit;
  } catch (error) {
    console.log(JSON.stringify({ error: error instanceof Error ? error.message : "Command failed" }));
    process.exitCode = 1;
  }
}

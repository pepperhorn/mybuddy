import { parseArgs } from "node:util";

type Spec = Record<string, "string" | "boolean">;
type Flags<S extends Spec> = { [K in keyof S]?: S[K] extends "boolean" ? boolean : string };

/** Strict flag parsing: unknown flags, duplicates and empty values are errors. */
export function parseFlags<S extends Spec>(args: string[], spec: S, allowEmpty: string[] = []): Flags<S> {
  const options = Object.fromEntries(Object.entries(spec).map(([k, type]) => [k, { type }]));
  const { values, tokens } = parseArgs({ args, tokens: true, options, allowPositionals: false });
  const seen = new Set<string>();
  for (const token of tokens) {
    if (token.kind !== "option") continue;
    if (seen.has(token.name)) throw new Error(`Duplicate --${token.name}`);
    seen.add(token.name);
    if (spec[token.name] === "string" && !token.value && !allowEmpty.includes(token.name)) {
      throw new Error(`Expected a value for --${token.name}`);
    }
  }
  return values as Flags<S>;
}

export function required(flags: Record<string, unknown>, names: string[], usage: string): void {
  const missing = names.filter((n) => flags[n] === undefined);
  if (missing.length > 0) throw new Error(`Usage: ${usage}`);
}

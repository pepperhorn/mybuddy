import { AsyncLocalStorage } from "node:async_hooks";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { test } from "bun:test";

// Bun test skips process exit hooks. Create this path only if a state write needs it.
export const runStateDir = process.env.MYBUDDY_STATE_DIR = join(tmpdir(), `mybuddy-run-${crypto.randomUUID()}`);
let active = runStateDir;
const scope = new AsyncLocalStorage<string>();
export const stateDir = () => (scope.getStore() ?? active) === active ? active : runStateDir;
process.env = new Proxy(process.env, {
  get: (env, key) => key === "MYBUDDY_STATE_DIR" ? stateDir() : Reflect.get(env, key),
  set: (env, key, value) => key === "MYBUDDY_STATE_DIR" ? (active = value || runStateDir, true) : Reflect.set(env, key, value),
});

// Bun 1.4.4 has no aroundEach and runs hooks and bodies in separate async contexts.
export function isolateTest(register: typeof test): typeof test {
  return new Proxy(register, {
    apply(target, receiver, args) {
      const index = args.findIndex(arg => typeof arg === "function");
      const body = args[index];
      args[index] = (...values: unknown[]) => scope.run(active, () => body(...values));
      return Reflect.apply(target, receiver, args);
    },
    get: (target, key) => key === "each" ? (rows: unknown[]) => isolateTest(target.each(rows) as typeof test) : Reflect.get(target, key),
  });
}

// Bun resets the default for each file and has no [test] timeout key.
const timeout = 'import { setDefaultTimeout as setMybuddyTestTimeout } from "bun:test"; setMybuddyTestTimeout(30_000);';

Bun.plugin({
  name: "mybuddy-test-timeout",
  setup(build) {
    build.onLoad({ filter: /[._](?:test|spec)\.ts$/ }, async ({ path }) => {
      if (!path.startsWith(import.meta.dir + "/")) return;
      const source = (await Bun.file(path).text()).replace(/^import \{ ([^\n}]+) \} from "bun:test";/m, (line, names: string) =>
        names.split(", ").includes("test") ? line.replace(/\btest\b/, "test as bunTest") +
          'import { isolateTest } from ' + JSON.stringify(import.meta.path) + '; const test = isolateTest(bunTest);' : line);
      return { contents: timeout + source, loader: "ts" };
    });
  },
});

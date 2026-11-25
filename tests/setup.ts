import { AsyncLocalStorage } from "node:async_hooks";
import { tmpdir } from "node:os";
import { extname, join } from "node:path";
import type { test } from "bun:test";
import ts from "typescript";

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
const testName = /[._](?:test|spec)\.(?:[cm]?[jt]s|[jt]sx)$/;
const testTree = new RegExp(`^${RegExp.escape(import.meta.dir + "/")}.*\\.(?:[cm]?[jt]s|[jt]sx)$`);
const transpiler = new Bun.Transpiler({ loader: "ts" });

Bun.plugin({
  name: "mybuddy-test-timeout",
  setup(build) {
    build.onLoad({ filter: testTree }, async ({ path }) => {
      const source = await Bun.file(path).text();
      // Bun.main is the test entry even when an explicit path has no test suffix.
      if (path !== Bun.main && !testName.test(path)) {
        const loader = path.endsWith(".tsx") ? "tsx" : path.endsWith(".jsx") ? "jsx" : path.endsWith("ts") ? "ts" : "js";
        return { contents: source, loader };
      }
      if (!path.endsWith(".ts")) throw new Error(`${path}: expected a .ts test, found ${extname(path)}`);
      const unsupported = new Error(`${path}: expected one named import from "bun:test" with unaliased test and no it`);
      const file = ts.createSourceFile(path, source, ts.ScriptTarget.Latest);
      const clause = file.statements.filter(ts.isImportDeclaration).find(({ moduleSpecifier }) =>
        ts.isStringLiteral(moduleSpecifier) && moduleSpecifier.text === "bun:test")?.importClause;
      const names = clause?.namedBindings;
      if (!names || !ts.isNamedImports(names) || clause.isTypeOnly || clause.name ||
          transpiler.scanImports(source).filter(i => i.path === "bun:test").length !== 1) throw unsupported;
      const [testImport, extra] = names.elements.filter(n =>
        !n.isTypeOnly && ["test", "it", "default"].includes((n.propertyName ?? n.name).text));
      if (!testImport || extra || testImport.name.text !== "test" || testImport.propertyName) throw unsupported;
      const rewritten = source.slice(0, testImport.getStart(file)) + "test as bunTest" + source.slice(testImport.end);
      const wrapper = `import { isolateTest as isolateMybuddyTest } from ${JSON.stringify(import.meta.path)}; const test = isolateMybuddyTest(bunTest);`;
      return { contents: `${timeout} ${wrapper} ${rewritten}`, loader: "ts" };
    });
  },
});

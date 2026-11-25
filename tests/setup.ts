// Bun resets the default for each file and has no [test] timeout key.
const timeout = 'import { setDefaultTimeout as setMybuddyTestTimeout } from "bun:test"; setMybuddyTestTimeout(30_000);';

Bun.plugin({
  name: "mybuddy-test-timeout",
  setup(build) {
    build.onLoad({ filter: /[._](?:test|spec)\.ts$/ }, async ({ path }) => {
      if (!path.startsWith(import.meta.dir + "/")) return;
      return { contents: timeout + await Bun.file(path).text(), loader: "ts" };
    });
  },
});

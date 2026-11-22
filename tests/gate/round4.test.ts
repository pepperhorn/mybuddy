// Review round 4: the supervisor has no code path that deletes anything.
import { appendFileSync } from "node:fs";
import { describe, expect, test } from "bun:test";
import { join } from "node:path";
import { runGate } from "../../src/commands/gate";
import { fakeGh, isMeta, PR_URL, policyFile, useTempState, ctx } from "./helpers";

useTempState();

const merge = async (fake: ReturnType<typeof fakeGh>) =>
  runGate(["merge", "--pr", PR_URL, "--project", "app"], { gh: fake.gh, policyPath: await policyFile() });

describe("no branch deletion", () => {
  test("no merge outcome sends a DELETE request or --delete-branch", async () => {
    let metas = 0;
    const outcomes: [string, ReturnType<typeof fakeGh>][] = [
      ["done", fakeGh()],
      ["done, CLI exited non-zero", fakeGh({ mergeCode: 1, mergeLands: true })],
      ["unexpected base", fakeGh({ views: [{}, {}, { baseRefName: "release" }] })],
      ["not merged", fakeGh({ mergeCode: 0, mergeLands: false })],
      ["readback failed", fakeGh({ intercept: (a) => (isMeta(a) && ++metas === 3 ? { code: 1, stdout: "", stderr: "x" } : undefined) })],
      ["completion cannot be written", fakeGh({ intercept: (a) => { if (a[1] === "merge") appendFileSync(join(ctx.dir, "audit.jsonl"), "partial"); return undefined; } })],
    ];
    for (const [name, fake] of outcomes) {
      const r = await merge(fake);
      expect(fake.merges, name).toHaveLength(1);
      expect(fake.deletes, name).toHaveLength(0);
      const args = fake.calls.flat();
      expect(args, name).not.toContain("DELETE");
      expect(args, name).not.toContain("-X");
      expect(args.some((x) => x.includes("--delete-branch")), name).toBe(false);
      expect(JSON.stringify(r.out), name).not.toContain("cleanup");
    }
  });

  test("the source has no delete code path", async () => {
    for await (const path of new Bun.Glob("src/**/*.ts").scan({ cwd: join(import.meta.dir, "../..") })) {
      const text = await Bun.file(join(import.meta.dir, "../..", path)).text();
      expect(text, path).not.toMatch(/DELETE|delete-branch|deleteHeadBranch|git\/refs/);
    }
  });
});

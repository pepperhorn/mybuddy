import { describe, expect, test } from "bun:test";
import { getPr, mergePr, parsePrUrl } from "../../src/github/pr";
import { fakeGh, PR_URL, SHA } from "./helpers";

describe("getPr", () => {
  test("builds facts from gh output", async () => {
    const { gh } = fakeGh({
      checks: [{ bucket: "pass" }, { bucket: "skipping" }, { bucket: "fail" }, { bucket: "cancel" }, { bucket: "pending" }],
      filePages: [[{ filename: "a.ts" }], [{ filename: "b.ts", previous_filename: ".env" }]],
      threadPages: [[{ resolved: true }, { resolved: false }], [{ resolved: false }]],
    });
    expect(await getPr(PR_URL, gh)).toEqual({
      repo: "acme/app", number: 7, headSha: SHA, isDraft: false, baseRef: "main", defaultBranch: "main",
      additions: 10, deletions: 5, files: ["a.ts", "b.ts", ".env"],
      checks: { total: 5, passed: 2, failed: 2, pending: 1 }, unresolvedThreads: 2, state: "OPEN",
    });
  });

  test("zero checks (gh errors) is total 0; failing and pending exit codes still parse", async () => {
    expect((await getPr(PR_URL, fakeGh({ checks: "none" }).gh)).checks).toEqual({ total: 0, passed: 0, failed: 0, pending: 0 });
    expect((await getPr(PR_URL, fakeGh({ checks: [{ bucket: "fail" }], checksCode: 1 }).gh)).checks.failed).toBe(1);
    expect((await getPr(PR_URL, fakeGh({ checks: [{ bucket: "pending" }], checksCode: 8 }).gh)).checks.pending).toBe(1);
  });

  test("an unknown check bucket counts as pending, a real gh error throws", async () => {
    expect((await getPr(PR_URL, fakeGh({ checks: [{ bucket: "weird" }] }).gh)).checks.pending).toBe(1);
    await expect(getPr(PR_URL, fakeGh({ checks: "error" }).gh)).rejects.toThrow();
  });

  test("rejects anything but a github.com PR URL without calling gh", async () => {
    const fake = fakeGh();
    for (const url of ["--repo=x/y", "https://example.com/a/b/pull/1", "https://github.com/a/b/issues/1", "https://github.com/a/b/pull/1/files"]) {
      await expect(getPr(url, fake.gh)).rejects.toThrow();
    }
    expect(fake.calls).toHaveLength(0);
    expect(parsePrUrl(PR_URL)).toEqual({ repo: "acme/app", number: 7 });
  });

  test("a gh answer for a different PR is rejected", async () => {
    await expect(getPr(PR_URL, fakeGh({ view: { number: 8, url: "https://github.com/acme/app/pull/8" } }).gh)).rejects.toThrow();
  });
});

describe("mergePr", () => {
  test("runs gh pr merge pinned to the head commit", async () => {
    const fake = fakeGh();
    const facts = await getPr(PR_URL, fake.gh);
    await mergePr(facts, "merge", fake.gh);
    expect(fake.merges).toEqual([["pr", "merge", "7", "--repo", "acme/app", "--merge", "--match-head-commit", SHA, "--delete-branch"]]);
  });
  test("throws when gh fails", async () => {
    const fake = fakeGh({ mergeCode: 1 });
    await expect(mergePr(await getPr(PR_URL, fake.gh), "squash", fake.gh)).rejects.toThrow();
  });
});

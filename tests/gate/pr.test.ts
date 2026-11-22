import { describe, expect, test } from "bun:test";
import { getPr, mergePr, parsePrUrl, PrFactsError } from "../../src/github/pr";
import { BASE_SHA, FAIL, fakeGh, PASS, PENDING, PR_URL, SHA } from "./helpers";

describe("getPr", () => {
  test("builds facts from gh output", async () => {
    const { gh } = fakeGh({
      runs: [PASS, { status: "completed", conclusion: "skipped" }, FAIL, { status: "completed", conclusion: "cancelled" }, PENDING],
      statuses: [{ state: "success" }],
      filePages: [
        [{ filename: "a.ts", status: "modified", additions: 3, deletions: 1 }],
        [{ filename: "b.ts", status: "renamed", previous_filename: ".env", additions: 2, deletions: 0 }],
      ],
      threadPages: [[{ resolved: true }, { resolved: false }], [{ resolved: false }]],
    });
    expect(await getPr(PR_URL, gh)).toEqual({
      repo: "acme/app", number: 7, headSha: SHA, baseSha: BASE_SHA, isDraft: false, baseRef: "main", defaultBranch: "main",
      additions: 5, deletions: 1, files: ["a.ts", "b.ts", ".env"], filesComplete: true,
      checks: { total: 6, passed: 3, failed: 2, pending: 1 }, unresolvedThreads: 2, state: "OPEN",
    });
  });

  test("zero checks come only from validated empty results", async () => {
    expect((await getPr(PR_URL, fakeGh({ runs: [] }).gh)).checks).toEqual({ total: 0, passed: 0, failed: 0, pending: 0 });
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
    await expect(getPr(PR_URL, fakeGh({ view: { number: 8, url: "https://github.com/acme/app/pull/8" } }).gh)).rejects.toThrow(PrFactsError);
  });
});

describe("mergePr", () => {
  test("runs gh pr merge pinned to the head commit", async () => {
    const fake = fakeGh();
    const facts = await getPr(PR_URL, fake.gh);
    await mergePr(facts, "merge", fake.gh);
    expect(fake.merges).toEqual([["pr", "merge", "7", "--repo", "github.com/acme/app", "--merge", "--match-head-commit", SHA]]);
  });
  test("reports a failed run instead of throwing: the caller reads the PR back", async () => {
    const fake = fakeGh({ mergeCode: 1 });
    expect(await mergePr(await getPr(PR_URL, fake.gh), "squash", fake.gh)).toEqual({ exitOk: false });
    const throwing = async () => { throw new Error("spawn failed"); };
    expect(await mergePr(await getPr(PR_URL, fakeGh().gh), "squash", throwing)).toEqual({ exitOk: false });
  });
});

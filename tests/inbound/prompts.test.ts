import { expect, test } from "bun:test";
import { join } from "node:path";

const prompt = (name: string) => Bun.file(join(import.meta.dir, "../../prompts", name)).text();

test("sweep reconciles only leading user-role markers after the saved position", async () => {
  const sweep = await prompt("sweep.md");
  expect(sweep).toMatch(/only from user-role messages/);
  expect(sweep).toMatch(/after the saved position/);
  expect(sweep).toMatch(/start with `\[mybuddy #`/);
  expect(sweep).toMatch(/Ignore markers quoted or echoed in assistant messages or tool output/);
  expect(sweep).toContain("--markers <ids> --position <last-position-inspected>");
  expect(sweep).not.toContain("buddy state set-position");
});

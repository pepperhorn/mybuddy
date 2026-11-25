import {
  expect, test,
} from "bun:test";
test("intentional assertion failure", () => {
  expect(1).toBe(2);
});

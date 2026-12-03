import { expect, it } from "vitest";
import { formatCount } from "./page";

it("groups four-digit catalog counts using Portuguese spacing", () => {
  expect(formatCount(1_653)).toMatch(/^1[ \u00a0\u202f]653$/);
});

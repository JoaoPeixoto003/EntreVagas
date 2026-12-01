import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["apps/web/**/*.test.{ts,tsx}", "packages/shared/**/*.test.ts"],
  },
  oxc: { jsx: { runtime: "automatic" } },
});

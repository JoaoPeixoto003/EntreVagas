import { fileURLToPath } from "node:url";
import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

const local = (path: string) => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig({
  root: local("./"),
  plugins: [
    cloudflareTest(async () => ({
      wrangler: { configPath: local("./wrangler.jsonc") },
      miniflare: {
        bindings: {
          TEST_MIGRATIONS: await readD1Migrations(local("./migrations")),
        },
      },
    })),
  ],
  test: { include: ["tests/*.test.ts"], setupFiles: ["./tests/setup.ts"] },
});

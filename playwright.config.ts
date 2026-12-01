import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: true,
  use: {
    baseURL: "http://127.0.0.1:5174",
    trace: "retain-on-failure",
    colorScheme: "light",
  },
  webServer: {
    command: "npm run dev -w @entrevagas/web -- --port 5174 --bypass-lock",
    url: "http://127.0.0.1:5174/",
    reuseExistingServer: false,
  },
});

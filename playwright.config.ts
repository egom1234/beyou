import { defineConfig, devices } from "@playwright/test";

// Tests run on the Workers build with their own throwaway database.
process.env.BEYOU_PERSIST_TO = ".wrangler/e2e";
const baseURL = "http://localhost:8799";

export default defineConfig({
  testDir: "tests/e2e",
  workers: 1, // one shared agenda
  use: { baseURL, locale: "es-ES", trace: "retain-on-failure" },
  projects: [{ name: "mobile", use: { ...devices["Pixel 7"] } }],
  webServer: { command: "npm run e2e:server", url: baseURL, timeout: 60_000 },
});

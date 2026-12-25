import { defineConfig, devices } from "@playwright/test";

// Tests run on the Workers build with their own throwaway database.
process.env.BEYOU_PERSIST_TO = ".wrangler/e2e";
const baseURL = "http://localhost:8799";

export default defineConfig({
  testDir: "tests/e2e",
  workers: 4,
  use: { baseURL, locale: "es-ES", trace: "retain-on-failure" },
  projects: [
    // These write to one shared agenda, so they run one at a time.
    { name: "flows", testIgnore: /pages\.spec|setup/, workers: 1, use: { ...devices["Pixel 7"] } },
    { name: "session", testMatch: /session\.setup/, dependencies: ["flows"] },
    { name: "pages", testMatch: /pages\.spec/, fullyParallel: true, dependencies: ["session"], use: { ...devices["Desktop Chrome"], storageState: ".wrangler/e2e-session.json" } },
  ],
  webServer: { command: "npm run e2e:server", url: baseURL, timeout: 60_000 },
});

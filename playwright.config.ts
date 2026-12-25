import { defineConfig, devices } from "@playwright/test";

// Set E2E_BASE_URL to test a server that is already running (e.g. `npm run preview`).
const external = process.env.E2E_BASE_URL;

export default defineConfig({
  testDir: "tests/e2e",
  use: { baseURL: external ?? "http://localhost:3000", locale: "es-ES", trace: "retain-on-failure" },
  projects: [{ name: "mobile", use: { ...devices["Pixel 7"] } }],
  webServer: external ? undefined : { command: "npm run dev", url: "http://localhost:3000", reuseExistingServer: true },
});

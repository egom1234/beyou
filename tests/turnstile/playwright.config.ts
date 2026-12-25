import { defineConfig, devices } from "@playwright/test";

// Needs internet and an up-to-date build. Uses Cloudflare's public test keys:
// one server accepts every answer and the other rejects them all.
const server = (port: number, secret: string) => {
  const db = `.wrangler/turnstile-${port}`;
  return {
    url: `http://localhost:${port}`, timeout: 60_000,
    command: `rm -rf ${db} && npx wrangler d1 migrations apply DB --local --persist-to ${db} && BEYOU_PERSIST_TO=${db} npx tsx scripts/seed.ts && `
      + `npx wrangler dev --port ${port} --inspector-port ${port + 1000} --var SITE_URL:http://localhost:${port} --var RESEND_API_KEY: `
      + `--var TURNSTILE_SITE_KEY:1x00000000000000000000AA --var TURNSTILE_SECRET_KEY:${secret} --persist-to ${db}`,
  };
};
export default defineConfig({
  testDir: ".",
  use: { ...devices["Pixel 7"], locale: "es-ES" },
  webServer: [server(8801, "1x0000000000000000000000000000000AA"), server(8802, "2x0000000000000000000000000000000AA")].map((s) => ({ ...s, cwd: "../.." })),
});

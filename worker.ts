// Worker entry point: the Next.js app plus the scheduled task for emails.
// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-ignore The file only exists after `opennextjs-cloudflare build`.
import app from "./.open-next/worker.js";
import { sign } from "./src/lib/sign";

const next = app as Required<Pick<ExportedHandler<CloudflareEnv>, "fetch">>;

export default {
  fetch: next.fetch,
  async scheduled(_controller, env, ctx) {
    const request = new Request(new URL("/api/cron", env.SITE_URL), {
      method: "POST", headers: { authorization: `Bearer ${await sign(env.AUTH_SECRET, "cron")}` },
    });
    const response = await next.fetch(request as Parameters<typeof next.fetch>[0], env, ctx);
    if (!response.ok) throw new Error(`Scheduled task failed: ${response.status}`);
  },
} satisfies ExportedHandler<CloudflareEnv>;

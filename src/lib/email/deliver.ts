import "server-only";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { createDb, getEnv } from "@/db/client";
import { deliverEmails, type EmailConfig } from "./queue";
import { createSender, emailConfigured } from "./sender";

export function emailConfig(env: CloudflareEnv): EmailConfig {
  return { secret: env.AUTH_SECRET, siteUrl: env.SITE_URL.replace(/\/$/, "") };
}
export async function emailsEnabled(): Promise<boolean> {
  return emailConfigured(await getEnv());
}

/**
 * Sends queued emails after the response. Never throws: the change is already saved,
 * and whatever fails here waits for the scheduled task.
 */
export async function deliverSoon(): Promise<void> {
  const { env, ctx } = await getCloudflareContext({ async: true });
  const work = async () => deliverEmails(createDb(env.DB), createSender(env), emailConfig(env));
  ctx.waitUntil(work().catch((error: unknown) => console.error("Email delivery failed", error)));
}

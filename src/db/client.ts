import "server-only";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { drizzle } from "drizzle-orm/d1";
import * as schema from "./schema";

export function createDb(d1: D1Database) {
  return drizzle(d1, { schema });
}
export type Db = ReturnType<typeof createDb>;

export async function getEnv(): Promise<CloudflareEnv> {
  return (await getCloudflareContext({ async: true })).env;
}
/** Public address without a final slash. */
export function siteUrl(env: Pick<CloudflareEnv, "SITE_URL">): string {
  if (!env.SITE_URL) throw new Error("Falta SITE_URL. En local, añádela a .dev.vars y reinicia el servidor.");
  return env.SITE_URL.replace(/\/$/, "");
}
export async function getDb(): Promise<Db> {
  return createDb((await getEnv()).DB);
}

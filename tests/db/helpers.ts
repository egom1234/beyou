import { readdirSync, readFileSync } from "node:fs";
import { getPlatformProxy } from "wrangler";
import { createDb } from "@/db/client";
import { seedStatements } from "@/db/seed-data";

/** Real local D1 engine, in memory, with every migration applied. */
export async function createTestDb({ seed = true } = {}) {
  const proxy = await getPlatformProxy<CloudflareEnv>({ configPath: "tests/db/wrangler.jsonc", persist: false });
  const d1 = proxy.env.DB;
  const migrations = readdirSync("drizzle").filter((f) => f.endsWith(".sql")).sort()
    .flatMap((f) => readFileSync(`drizzle/${f}`, "utf8").split("--> statement-breakpoint"));
  await d1.batch(migrations.map((statement) => d1.prepare(statement)));
  if (seed) await d1.batch(seedStatements().map((statement) => d1.prepare(statement)));
  return { d1, db: createDb(d1), dispose: () => proxy.dispose() };
}

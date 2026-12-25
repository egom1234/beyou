import "server-only";
import { and, count, eq, gt, lt } from "drizzle-orm";
import type { Db } from "@/db/client";
import { loginAttempts } from "@/db/schema";

const WINDOW_MS = 15 * 60_000;

/** Records one attempt per key. False when any key exceeds its limit in 15 minutes. */
export async function withinLimits(db: Db, limits: [key: string, max: number][], now = new Date()): Promise<boolean> {
  const since = new Date(now.getTime() - WINDOW_MS);
  // Record first and count afterwards, so parallel attempts cannot dodge the limit.
  await db.delete(loginAttempts).where(lt(loginAttempts.at, since));
  await db.insert(loginAttempts).values(limits.map(([key]) => ({ key, at: now })));
  for (const [key, max] of limits) {
    const [row] = await db.select({ n: count() }).from(loginAttempts)
      .where(and(eq(loginAttempts.key, key), gt(loginAttempts.at, since)));
    if ((row?.n ?? 0) > max) return false;
  }
  return true;
}

import "server-only";
import { and, count, eq, gt, lt } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/db/client";
import { loginAttempts, users } from "@/db/schema";
import { hashPassword, verifyPassword } from "./password";

const WINDOW_MS = 15 * 60_000;
const credentialsSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email()),
  password: z.string().min(1).max(200),
});

let dummyHash: Promise<string> | undefined;

/** Returns the user, or null for any failure, without revealing which one. */
export async function checkCredentials(db: Db, input: unknown, ip: string, now = new Date()) {
  const parsed = credentialsSchema.safeParse(input);
  if (!parsed.success) return null;
  const { email, password } = parsed.data;
  const since = new Date(now.getTime() - WINDOW_MS);

  // The wide per-email limit stops distributed guessing without letting one
  // person lock somebody else out with five bad tries.
  const pairKey = `pair:${email}|${ip}`;
  const limits: [string, number][] = [[pairKey, 5], [`ip:${ip}`, 20], [`email:${email}`, 50]];

  // Record first and count afterwards, so parallel attempts cannot dodge the limit.
  await db.delete(loginAttempts).where(lt(loginAttempts.at, since));
  await db.insert(loginAttempts).values(limits.map(([key]) => ({ key, at: now })));
  for (const [key, max] of limits) {
    const [row] = await db.select({ n: count() }).from(loginAttempts)
      .where(and(eq(loginAttempts.key, key), gt(loginAttempts.at, since)));
    if ((row?.n ?? 0) > max) return null;
  }

  const user = await db.query.users.findFirst({ where: eq(users.email, email) });
  // Always verify something, so timing does not reveal which emails exist.
  const hash = user?.passwordHash ?? (await (dummyHash ??= hashPassword(crypto.randomUUID())));
  const valid = await verifyPassword(password, hash);
  if (!user || !user.active || !valid) return null;

  await db.delete(loginAttempts).where(eq(loginAttempts.key, pairKey));
  return user;
}

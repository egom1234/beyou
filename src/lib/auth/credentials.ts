import "server-only";
import { eq } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/db/client";
import { loginAttempts, users } from "@/db/schema";
import { withinLimits } from "@/lib/rate-limit";
import { hashPassword, verifyPassword } from "./password";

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

  // The wide per-email limit stops distributed guessing without letting one
  // person lock somebody else out with five bad tries.
  const pairKey = `pair:${email}|${ip}`;
  const allowed = await withinLimits(db, [[pairKey, 5], [`ip:${ip}`, 20], [`email:${email}`, 50]], now);
  if (!allowed) return null;

  const user = await db.query.users.findFirst({ where: eq(users.email, email) });
  // Always verify something, so timing does not reveal which emails exist.
  const hash = user?.passwordHash ?? (await (dummyHash ??= hashPassword(crypto.randomUUID())));
  const valid = await verifyPassword(password, hash);
  if (!user || !user.active || !valid) return null;

  await db.delete(loginAttempts).where(eq(loginAttempts.key, pairKey));
  return user;
}

import "server-only";
import { and, asc, eq, ne, sql } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/db/client";
import { ROLES, staff, users } from "@/db/schema";
import { hashPassword, MIN_PASSWORD_LENGTH, verifyPassword } from "@/lib/auth/password";
import { type Actor, assertCan } from "@/lib/auth/permissions";
import { withinLimits } from "@/lib/rate-limit";
import { audit, PanelError, writeAll } from "./core";

export const passwordSchema = z.string().min(MIN_PASSWORD_LENGTH, `La contraseña necesita al menos ${MIN_PASSWORD_LENGTH} caracteres.`).max(200);
export const userSchema = z.object({
  name: z.string().trim().min(1, "Escribe el nombre.").max(80),
  email: z.string().trim().toLowerCase().pipe(z.email("El email no es válido.")),
  role: z.enum(ROLES),
  staffId: z.string().max(64).transform((v) => v || null),
  active: z.boolean(),
}).refine((u) => u.role !== "stylist" || u.staffId, "Elige qué profesional es esta persona.");
export type UserInput = z.output<typeof userSchema>;

export async function listUsers(db: Db, actor: Actor) {
  assertCan(actor, "users:manage");
  return db.select({ id: users.id, name: users.name, email: users.email, role: users.role, active: users.active, staffId: users.staffId, staffName: staff.name })
    .from(users).leftJoin(staff, eq(staff.id, users.staffId)).orderBy(asc(users.name));
}

/** A new password is required for new users and optional afterwards. It signs that person out everywhere. */
export async function saveUser(db: Db, actor: Actor, id: string | null, input: UserInput, password: string | null): Promise<void> {
  assertCan(actor, "users:manage");
  if (!id && !password) throw new PanelError("Escribe una contraseña.");
  if (id === actor.id && (!input.active || input.role !== "admin")) throw new PanelError("No puedes quitarte a ti el acceso de administrador.");
  if (await db.query.users.findFirst({ where: and(eq(users.email, input.email), id ? ne(users.id, id) : undefined) })) {
    throw new PanelError("Ya hay un usuario con ese email.");
  }
  const passwordHash = password ? await hashPassword(password) : null;
  const userId = id ?? crypto.randomUUID();
  await writeAll(db, [
    id
      ? db.update(users).set({ ...input, ...(passwordHash ? { passwordHash, sessionVersion: sql`${users.sessionVersion} + 1` } : {}) }).where(eq(users.id, id))
      : db.insert(users).values({ ...input, id: userId, passwordHash: passwordHash! }),
    audit(db, actor, "user", userId, id ? "edit" : "create", { role: input.role, active: input.active, password: Boolean(password) }),
  ]);
}

export async function changeOwnPassword(db: Db, actor: Actor, current: string, next: string): Promise<void> {
  if (!(await withinLimits(db, [[`password:${actor.id}`, 5]]))) throw new PanelError("Demasiados intentos. Espera 15 minutos.");
  const user = await db.query.users.findFirst({ where: eq(users.id, actor.id) });
  if (!user || !(await verifyPassword(current, user.passwordHash))) throw new PanelError("La contraseña actual no es correcta.");
  await writeAll(db, [
    db.update(users).set({ passwordHash: await hashPassword(next), sessionVersion: user.sessionVersion + 1 }).where(eq(users.id, actor.id)),
    audit(db, actor, "user", actor.id, "password"),
  ]);
}

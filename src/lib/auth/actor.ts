import "server-only";
import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { cache } from "react";
import { type Db, getDb } from "@/db/client";
import { users } from "@/db/schema";
import { auth } from ".";
import { type Actor, can, ForbiddenError, type Permission } from "./permissions";

/** Role and status come from the database, so changes apply on the next request. */
export async function loadActor(db: Db, userId: string, sessionVersion: number): Promise<Actor | null> {
  const user = await db.query.users.findFirst({ where: eq(users.id, userId) });
  if (!user || !user.active || user.sessionVersion !== sessionVersion) return null;
  return { id: user.id, name: user.name, email: user.email, role: user.role, staffId: user.staffId };
}

export const getActor = cache(async (): Promise<Actor | null> => {
  const session = await auth();
  return session?.userId ? loadActor(await getDb(), session.userId, session.sessionVersion) : null;
});

/** For pages: sends visitors without a session to the login screen. */
export async function requireActor(): Promise<Actor> {
  return (await getActor()) ?? redirect("/admin/login");
}

/** For pages: people without the permission go back to the panel's home. */
export async function requirePage(permission: Permission): Promise<Actor> {
  const actor = await requireActor();
  return can(actor.role, permission) ? actor : redirect("/admin");
}

/** For actions that only read. Writing actions use panelAction. */
export async function requirePermission(permission: Permission): Promise<Actor> {
  const actor = await getActor();
  if (!actor || !can(actor.role, permission)) throw new ForbiddenError();
  return actor;
}

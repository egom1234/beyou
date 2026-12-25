import type { Role } from "@/db/schema";

export const PERMISSIONS = [
  "agenda:all", "agenda:own", "customers:manage", "closures:manage",
  "services:manage", "team:manage", "reports:view", "settings:manage", "users:manage",
] as const;
export type Permission = (typeof PERMISSIONS)[number];

const GRANTS: Record<Role, readonly Permission[]> = {
  admin: PERMISSIONS,
  reception: ["agenda:all", "agenda:own", "customers:manage"],
  stylist: ["agenda:own"],
};

export type Actor = { id: string; name: string; email: string; role: Role; staffId: string | null };

export function can(role: Role, permission: Permission): boolean {
  return GRANTS[role].includes(permission);
}

/** Admins and reception reach every agenda; a stylist only their own. */
export function canAccessAgenda(actor: Pick<Actor, "role" | "staffId">, staffId: string): boolean {
  if (can(actor.role, "agenda:all")) return true;
  return can(actor.role, "agenda:own") && actor.staffId !== null && actor.staffId === staffId;
}

export class ForbiddenError extends Error {
  constructor() {
    super("No tienes permiso para hacer esto.");
    this.name = "ForbiddenError";
  }
}

export function assertCan(actor: Actor, permission: Permission): void {
  if (!can(actor.role, permission)) throw new ForbiddenError();
}
export function assertAgenda(actor: Actor, staffId: string): void {
  if (!canAccessAgenda(actor, staffId)) throw new ForbiddenError();
}

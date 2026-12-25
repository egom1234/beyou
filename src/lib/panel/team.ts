import "server-only";
import { and, asc, count, eq, gt, inArray } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/db/client";
import { appointments, services, staff, staffAbsences, staffBreaks, staffServices, staffShifts } from "@/db/schema";
import { type Actor, assertCan } from "@/lib/auth/permissions";
import { audit, PanelError, writeAll } from "./core";

/** Weekly ranges that do not overlap within a day. */
export const weekSchema = z.array(z.object({
  weekday: z.number().int().min(1).max(7), startMin: z.number().int().min(0).max(1439), endMin: z.number().int().min(1).max(1440),
}).refine((r) => r.startMin < r.endMin, "Cada tramo debe terminar después de empezar.")).max(42).refine((ranges) =>
  ranges.every((a, i) => ranges.slice(i + 1).every((b) => a.weekday !== b.weekday || a.endMin <= b.startMin || b.endMin <= a.startMin)),
"Hay tramos que se solapan en el mismo día.");

export const staffSchema = z.object({
  name: z.string().trim().min(1, "Escribe el nombre.").max(60),
  bio: z.string().trim().max(500),
  color: z.string().regex(/^#[0-9a-f]{6}$/i, "Elige un color."),
  active: z.boolean(), onlineBookable: z.boolean(), provisional: z.boolean(),
  shifts: weekSchema, breaks: weekSchema, serviceIds: z.array(z.string().max(64)).max(200),
});
export type StaffInput = z.output<typeof staffSchema>;

/** Names for menus and calendar columns. Everyone on the panel may see them. */
export async function listStaff(db: Db, { activeOnly = false } = {}) {
  return db.select().from(staff).where(activeOnly ? eq(staff.active, true) : undefined).orderBy(asc(staff.sortOrder), asc(staff.id));
}

export async function getStaff(db: Db, actor: Actor, id: string) {
  assertCan(actor, "team:manage");
  const person = await db.query.staff.findFirst({ where: eq(staff.id, id) });
  if (!person) return null;
  const [shifts, breaks, skills, absences] = await db.batch([
    db.select().from(staffShifts).where(eq(staffShifts.staffId, id)).orderBy(asc(staffShifts.weekday), asc(staffShifts.startMin)),
    db.select().from(staffBreaks).where(eq(staffBreaks.staffId, id)).orderBy(asc(staffBreaks.weekday), asc(staffBreaks.startMin)),
    db.select().from(staffServices).where(eq(staffServices.staffId, id)),
    db.select().from(staffAbsences).where(and(eq(staffAbsences.staffId, id), gt(staffAbsences.endAt, new Date()))).orderBy(asc(staffAbsences.startAt)),
  ]);
  return { ...person, shifts, breaks, serviceIds: skills.map((s) => s.serviceId), absences };
}

export async function saveStaff(db: Db, actor: Actor, id: string | null, input: StaffInput): Promise<string> {
  assertCan(actor, "team:manage");
  const { shifts, breaks, serviceIds, ...fields } = input;
  const staffId = id ?? crypto.randomUUID();
  if (id && !input.active) {
    const [row] = await db.select({ n: count() }).from(appointments).where(and(
      eq(appointments.staffId, id), gt(appointments.endAt, new Date()), inArray(appointments.status, ["pending", "confirmed", "in_progress"]),
    ));
    if (row?.n) throw new PanelError(`Tiene ${row.n} citas pendientes. Pásalas a otra persona antes de desactivar su ficha.`);
  }
  const known = new Set((await db.select({ id: services.id }).from(services)).map((s) => s.id));
  await writeAll(db, [
    id ? db.update(staff).set(fields).where(eq(staff.id, id)) : db.insert(staff).values({ ...fields, id: staffId, sortOrder: await db.$count(staff) }),
    db.delete(staffShifts).where(eq(staffShifts.staffId, staffId)),
    db.delete(staffBreaks).where(eq(staffBreaks.staffId, staffId)),
    db.delete(staffServices).where(eq(staffServices.staffId, staffId)),
    ...shifts.map((r) => db.insert(staffShifts).values({ ...r, staffId })),
    ...breaks.map((r) => db.insert(staffBreaks).values({ ...r, staffId })),
    ...[...new Set(serviceIds)].filter((s) => known.has(s)).map((serviceId) => db.insert(staffServices).values({ staffId, serviceId })),
    audit(db, actor, "staff", staffId, id ? "edit" : "create"),
  ]);
  return staffId;
}

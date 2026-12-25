import "server-only";
import { and, asc, eq, inArray } from "drizzle-orm";
import type { Db } from "@/db/client";
import { appointmentItems, appointments, auditLog, busyRanges, staff } from "@/db/schema";
import { queueEmail } from "@/lib/email/queue";
import { getSettings } from "@/lib/settings";
import { findSlots } from "./availability";
import { BookingError, fromDatabase } from "./errors";
import { loadAvailability } from "./load";
import { buildPlan, busyAt, spanAt } from "./plan";
import { customerCanChange } from "./policy";
import { localDate } from "./time";
import { hashToken } from "./token";
import { findWeek, type Week } from "./week";

const LIVE = ["pending", "confirmed"] as const;

/** The appointment behind a customer's secret link, or null. */
export async function findByToken(db: Db, token: string) {
  if (!/^[\w-]{43}$/.test(token)) return null;
  const [row] = await db.select({ appointment: appointments, staffName: staff.name }).from(appointments)
    .innerJoin(staff, eq(staff.id, appointments.staffId))
    .where(eq(appointments.manageTokenHash, await hashToken(token)));
  if (!row) return null;
  const items = await db.select().from(appointmentItems)
    .where(eq(appointmentItems.appointmentId, row.appointment.id)).orderBy(asc(appointmentItems.position));
  return { ...row, items };
}
export type ManagedAppointment = NonNullable<Awaited<ReturnType<typeof findByToken>>>;

/** Rebuilt from the frozen services, so later price or duration edits do not apply. */
function frozenPlan({ items }: ManagedAppointment) {
  return buildPlan(items.map((item) => ({ ...item, serviceId: item.serviceId ?? "" })));
}

async function requireChangeable(db: Db, token: string, now: number) {
  const [found, rules] = await Promise.all([findByToken(db, token), getSettings(db, "booking")]);
  if (!found || !customerCanChange(found.appointment, rules.cancelNoticeMin, now)) throw new BookingError("TOO_LATE");
  return { found, rules, plan: frozenPlan(found) };
}

export async function cancelByCustomer(db: Db, token: string, now = Date.now()): Promise<void> {
  const { found } = await requireChangeable(db, token, now);
  const { id } = found.appointment;
  await db.batch([
    db.update(appointments).set({ status: "cancelled", cancelledAt: new Date(now), cancelledBy: "customer" })
      .where(and(eq(appointments.id, id), inArray(appointments.status, LIVE))),
    db.insert(auditLog).values({ actor: "customer", entity: "appointment", entityId: id, action: "cancel", changes: {} }),
    queueEmail(db, id, "cancelled"),
    queueEmail(db, id, "salon-cancelled"),
  ]);
}

/** Free times to move the appointment to, with the same stylist. */
export async function rescheduleWeek(db: Db, token: string, from: string | null, now = Date.now()): Promise<Week> {
  const { found, rules, plan } = await requireChangeable(db, token, now);
  const { id, staffId } = found.appointment;
  return findWeek(db, plan, rules, { from, staffId, ignoreAppointmentId: id }, now);
}

export async function rescheduleByCustomer(db: Db, token: string, start: number, now = Date.now()): Promise<void> {
  const { found, rules, plan } = await requireChangeable(db, token, now);
  const { id, staffId, startAt, status } = found.appointment;
  const date = localDate(start);
  const input = await loadAvailability(db, plan.items.map((i) => i.serviceId).filter(Boolean), date, date, id);
  const slot = findSlots(input, plan, rules, date, now).find((s) => s.start === start);
  if (!slot?.staffIds.includes(staffId)) throw new BookingError("SLOT_TAKEN");

  const span = spanAt(plan, start);
  try {
    // If the salon cancels meanwhile, a trigger refuses the new ranges and all of this rolls back.
    await db.batch([
      db.delete(busyRanges).where(eq(busyRanges.appointmentId, id)),
      db.update(appointments).set({
        startAt: new Date(span.start), endAt: new Date(span.end), scheduledBy: "online",
        status: rules.autoConfirm ? status : "pending",
      }).where(eq(appointments.id, id)),
      db.insert(busyRanges).values(busyAt(plan, start).map((r) => ({
        appointmentId: id, staffId, startAt: new Date(r.start), endAt: new Date(r.end),
      }))),
      db.insert(auditLog).values({
        actor: "customer", entity: "appointment", entityId: id, action: "reschedule", changes: { from: startAt.getTime(), to: start },
      }),
      queueEmail(db, id, rules.autoConfirm ? "rescheduled" : "pending"),
      queueEmail(db, id, "salon-moved"),
    ]);
  } catch (error) {
    throw fromDatabase(error) ?? error;
  }
}

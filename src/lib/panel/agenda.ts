import "server-only";
import { and, asc, count, desc, eq, gt, gte, inArray, lt, ne, or, type SQL, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import {
  APPOINTMENT_STATUSES, appointmentItems, appointments, auditLog, busyRanges, customers, staff, users,
} from "@/db/schema";
import { type Actor, assertAgenda, assertCan, can } from "@/lib/auth/permissions";
import { fitsSchedule } from "@/lib/booking/availability";
import { fromDatabase } from "@/lib/booking/errors";
import { loadAvailability, loadPlan, type ServiceSelection } from "@/lib/booking/load";
import { type BookingPlan, buildPlan, busyAt, spanAt } from "@/lib/booking/plan";
import { localDate } from "@/lib/booking/time";
import { queueEmail } from "@/lib/email/queue";
import { audit, containsText, PanelError, type Statement, writeAll } from "./core";
import { type CustomerInput, insertCustomer } from "./customers";
import { NEXT_STATUSES, type Status } from "./status";

export type AgendaFilter = {
  from?: number; to?: number; staffId?: string; customerId?: string; status?: Status; search?: string;
  hideCancelled?: boolean; newestFirst?: boolean; limit?: number; offset?: number;
};

/** Stylists only ever see their own rows, whatever they ask for. */
function visible(actor: Actor, filter: AgendaFilter): SQL | undefined {
  const digits = filter.search?.replace(/\D/g, "") ?? "";
  return and(
    can(actor.role, "agenda:all") ? undefined : eq(appointments.staffId, actor.staffId ?? ""),
    filter.from === undefined ? undefined : gt(appointments.endAt, new Date(filter.from)),
    filter.to === undefined ? undefined : lt(appointments.startAt, new Date(filter.to)),
    filter.staffId ? eq(appointments.staffId, filter.staffId) : undefined,
    filter.customerId ? eq(appointments.customerId, filter.customerId) : undefined,
    filter.status ? eq(appointments.status, filter.status) : undefined,
    filter.hideCancelled ? ne(appointments.status, "cancelled") : undefined,
    filter.search ? or(containsText(customers.name, filter.search), digits.length >= 3 ? sql`instr(${customers.phone}, ${digits}) > 0` : undefined) : undefined,
  );
}

export async function listAppointments(db: Db, actor: Actor, filter: AgendaFilter) {
  assertCan(actor, "agenda:own");
  const order = filter.newestFirst ? desc : asc;
  const rows = await db.select({
    id: appointments.id, startAt: appointments.startAt, endAt: appointments.endAt, status: appointments.status,
    staffId: appointments.staffId, staffName: staff.name, staffColor: staff.color,
    customerId: customers.id, customerName: customers.name, phone: customers.phone,
    priceCents: appointments.priceCents, priceIsFrom: appointments.priceIsFrom, durationMin: appointments.durationMin,
    services: sql<string>`(SELECT group_concat(name, ' + ') FROM (SELECT name FROM appointment_items WHERE appointment_id = ${appointments.id} ORDER BY position))`,
    busy: sql<string>`(SELECT json_group_array(json_array(start_at, end_at)) FROM busy_ranges WHERE appointment_id = ${appointments.id})`,
  }).from(appointments)
    .innerJoin(customers, eq(customers.id, appointments.customerId))
    .innerJoin(staff, eq(staff.id, appointments.staffId))
    .where(visible(actor, filter)).orderBy(order(appointments.startAt), asc(appointments.id))
    .limit(filter.limit ?? 2000).offset(filter.offset ?? 0);
  return rows.map((row) => ({
    ...row, startAt: row.startAt.getTime(), endAt: row.endAt.getTime(), busy: JSON.parse(row.busy) as [number, number][],
  }));
}
export type AgendaEntry = Awaited<ReturnType<typeof listAppointments>>[number];

export async function countAppointments(db: Db, actor: Actor, filter: AgendaFilter): Promise<number> {
  assertCan(actor, "agenda:own");
  const [row] = await db.select({ n: count() }).from(appointments)
    .innerJoin(customers, eq(customers.id, appointments.customerId)).where(visible(actor, filter));
  return row?.n ?? 0;
}

export async function getAppointment(db: Db, actor: Actor, id: string) {
  const [row] = await db.select({ appointment: appointments, customer: customers, staffName: staff.name }).from(appointments)
    .innerJoin(customers, eq(customers.id, appointments.customerId))
    .innerJoin(staff, eq(staff.id, appointments.staffId)).where(eq(appointments.id, id));
  if (!row) return null;
  assertAgenda(actor, row.appointment.staffId);
  const [items, history] = await db.batch([
    db.select().from(appointmentItems).where(eq(appointmentItems.appointmentId, id)).orderBy(asc(appointmentItems.position)),
    db.select({ id: auditLog.id, action: auditLog.action, actor: auditLog.actor, at: auditLog.at, changes: auditLog.changes, userName: users.name })
      .from(auditLog).leftJoin(users, eq(users.id, auditLog.userId))
      .where(and(eq(auditLog.entity, "appointment"), eq(auditLog.entityId, id))).orderBy(desc(auditLog.at)).limit(50),
  ]);
  return { ...row, items, history };
}

/** Saved is false when the time is outside the schedule and nobody has accepted that yet. */
export type SaveResult = { saved: true; id: string } | { saved: false; reason: string };

async function outsideSchedule(db: Db, plan: BookingPlan, staffId: string, start: number, ignoreId = "") {
  const date = localDate(start);
  const input = await loadAvailability(db, null, date, date, ignoreId);
  if (!input.staff.some((s) => s.id === staffId)) throw new PanelError("Ese profesional no está activo.");
  return !fitsSchedule(input, plan, staffId, start);
}
const OUTSIDE = "Esa hora cae fuera del horario, en un descanso, en un cierre o en una ausencia.";

function rangeWrites(db: Db, plan: BookingPlan, appointmentId: string, staffId: string, start: number) {
  return db.insert(busyRanges).values(busyAt(plan, start).map((r) => ({
    appointmentId, staffId, startAt: new Date(r.start), endAt: new Date(r.end),
  })));
}
function itemWrites(db: Db, plan: BookingPlan, appointmentId: string): Statement[] {
  return plan.items.map((item, position) =>
    db.insert(appointmentItems).values({ ...item, serviceId: item.serviceId || null, appointmentId, position }));
}
async function writeAgenda(db: Db, statements: Statement[]): Promise<void> {
  try {
    await writeAll(db, statements);
  } catch (error) {
    if (fromDatabase(error)?.code === "SLOT_TAKEN") throw new PanelError("Ese profesional ya está ocupado a esa hora.");
    if (String((error as Error).cause ?? error).includes("BUSY_RANGE_MISMATCH")) throw new PanelError("La cita ha cambiado mientras la editabas. Recarga la página.");
    throw error;
  }
}

export type NewAppointment = {
  customer: { id: string } | { create: CustomerInput };
  selection: ServiceSelection[]; staffId: string; start: number; notes: string; override: boolean;
  /** Email the customer. Nothing is sent when they have no address. */
  notify: boolean;
};
export async function createAppointment(db: Db, actor: Actor, input: NewAppointment): Promise<SaveResult> {
  assertCan(actor, "agenda:all");
  const plan = await loadPlan(db, input.selection);
  if (!input.override && await outsideSchedule(db, plan, input.staffId, input.start)) return { saved: false, reason: OUTSIDE };
  const id = crypto.randomUUID();
  const span = spanAt(plan, input.start);
  const created = "create" in input.customer ? insertCustomer(db, actor, input.customer.create) : null;
  const customerId = created?.id ?? (input.customer as { id: string }).id;
  if (!created && !(await db.query.customers.findFirst({ where: eq(customers.id, customerId) }))) throw new PanelError("Elige un cliente.");
  await writeAgenda(db, [
    ...(created?.writes ?? []),
    db.insert(appointments).values({
      id, customerId, staffId: input.staffId, startAt: new Date(span.start), endAt: new Date(span.end), status: "confirmed",
      scheduledBy: "panel", source: "panel", priceCents: plan.priceCents, priceIsFrom: plan.priceIsFrom,
      durationMin: plan.durationMin, internalNotes: input.notes,
    }),
    ...itemWrites(db, plan, id),
    rangeWrites(db, plan, id, input.staffId, input.start),
    audit(db, actor, "appointment", id, "create", { start: input.start, staffId: input.staffId }),
    ...(input.notify && input.start > Date.now() ? [queueEmail(db, id, "confirmation")] : []),
  ]);
  return { saved: true, id };
}

export type AppointmentEdit = {
  start?: number; staffId?: string; internalNotes?: string; priceCents?: number;
  /** New services, priced as of today. Leave out to keep the frozen ones. */
  selection?: ServiceSelection[];
  override: boolean;
  notify: boolean;
};
export async function editAppointment(db: Db, actor: Actor, id: string, edit: AppointmentEdit): Promise<SaveResult> {
  const found = await getAppointment(db, actor, id);
  if (!found) throw new PanelError("Esta cita ya no existe.");
  const { appointment, items } = found;
  const staffId = edit.staffId ?? appointment.staffId;
  assertAgenda(actor, staffId);
  if (appointment.status === "cancelled") throw new PanelError("Una cita cancelada no se puede editar. Crea otra.");

  const start = edit.start ?? appointment.startAt.getTime();
  const plan = edit.selection
    ? await loadPlan(db, edit.selection)
    : buildPlan(items.map((item) => ({ ...item, serviceId: item.serviceId ?? "" })));
  const rescheduled = start !== appointment.startAt.getTime() || staffId !== appointment.staffId || Boolean(edit.selection);
  if (rescheduled && !edit.override && await outsideSchedule(db, plan, staffId, start, id)) return { saved: false, reason: OUTSIDE };

  const span = spanAt(plan, start);
  const priceCents = edit.priceCents ?? (edit.selection ? plan.priceCents : appointment.priceCents);
  await writeAgenda(db, [
    ...(rescheduled ? [db.delete(busyRanges).where(eq(busyRanges.appointmentId, id))] : []),
    ...(edit.selection ? [db.delete(appointmentItems).where(eq(appointmentItems.appointmentId, id)), ...itemWrites(db, plan, id)] : []),
    db.update(appointments).set({
      staffId, priceCents, internalNotes: edit.internalNotes ?? appointment.internalNotes,
      // An agreed price is no longer a "from" price.
      priceIsFrom: edit.priceCents !== undefined && edit.priceCents !== appointment.priceCents ? false : edit.selection ? plan.priceIsFrom : appointment.priceIsFrom,
      ...(rescheduled ? { startAt: new Date(span.start), endAt: new Date(span.end), durationMin: plan.durationMin, scheduledBy: "panel" as const } : {}),
    }).where(eq(appointments.id, id)),
    ...(rescheduled ? [rangeWrites(db, plan, id, staffId, start)] : []),
    audit(db, actor, "appointment", id, rescheduled ? "reschedule" : "edit", rescheduled
      ? { from: appointment.startAt.getTime(), to: start, fromStaff: appointment.staffId, toStaff: staffId }
      : { priceCents }),
    ...(rescheduled && edit.notify && start > Date.now() ? [queueEmail(db, id, "rescheduled")] : []),
  ]);
  return { saved: true, id };
}

export async function setStatus(db: Db, actor: Actor, id: string, status: Status): Promise<void> {
  const found = await getAppointment(db, actor, id);
  if (!found) throw new PanelError("Esta cita ya no existe.");
  const from = found.appointment.status;
  if (!APPOINTMENT_STATUSES.includes(status) || !NEXT_STATUSES[from].includes(status)) throw new PanelError("Ese cambio de estado no es posible.");
  await writeAll(db, [
    db.update(appointments).set({
      status, ...(status === "cancelled" ? { cancelledAt: new Date(), cancelledBy: "salon" as const } : {}),
    }).where(and(eq(appointments.id, id), eq(appointments.status, from))),
    audit(db, actor, "appointment", id, "status", { from, to: status }),
    ...(status === "cancelled" && found.appointment.startAt.getTime() > Date.now() ? [queueEmail(db, id, "cancelled")] : []),
    ...(from === "pending" && status === "confirmed" ? [queueEmail(db, id, "confirmation")] : []),
  ]);
}

/** Appointments still to happen inside a period: the ones a closure would affect. */
export async function liveBetween(db: Db, startAt: Date, endAt: Date, staffId: string | null) {
  return db.select({ id: appointments.id, startAt: appointments.startAt, customerName: customers.name, phone: customers.phone, staffName: staff.name })
    .from(appointments).innerJoin(customers, eq(customers.id, appointments.customerId)).innerJoin(staff, eq(staff.id, appointments.staffId))
    .where(and(
      lt(appointments.startAt, endAt), gt(appointments.endAt, startAt), gte(appointments.endAt, new Date()),
      inArray(appointments.status, ["pending", "confirmed", "in_progress"]), staffId ? eq(appointments.staffId, staffId) : undefined,
    )).orderBy(asc(appointments.startAt)).limit(500);
}

import "server-only";
import { and, asc, eq, gt, inArray, isNotNull, lt, lte, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { appointmentItems, appointments, customers, emailLog, emailTemplates, eventRequests, staff } from "@/db/schema";
import { formatFullDay, formatLongDate, formatPhone, formatPrice, formatTime } from "@/lib/booking/format";
import { appointmentToken, hashToken } from "@/lib/booking/token";
import { EVENT_NAMES } from "@/lib/events";
import { getSettings } from "@/lib/settings";
import { toIcs } from "./ics";
import type { EmailMessage, EmailSender } from "./sender";
import { type EmailKind, fill, SALON_NOTICES, type SalonNotice, type TemplateKey, TEMPLATES, toHtml, type Values } from "./templates";

const HOUR = 3_600_000;
const MAX_ATTEMPTS = 6;

/** Add this to the batch that changes the appointment, so neither happens without the other. */
export function queueEmail(db: Db, appointmentId: string, kind: EmailKind, version: string = crypto.randomUUID()) {
  return db.insert(emailLog).values({
    dedupeKey: `${appointmentId}:${kind}:${version}`, appointmentId, template: kind, status: "queued", nextAttemptAt: new Date(),
  }).onConflictDoNothing();
}

/** Tells the salon about a wedding or event. Add it to the batch that saves the request. */
export function queueEventNotice(db: Db, eventRequestId: string) {
  return db.insert(emailLog).values({
    dedupeKey: `${eventRequestId}:salon-event`, eventRequestId, template: "salon-event", status: "queued", nextAttemptAt: new Date(),
  });
}

async function loadContext(db: Db, appointmentId: string) {
  const [row] = await db.select({ appointment: appointments, customer: customers, staffName: staff.name }).from(appointments)
    .innerJoin(customers, eq(customers.id, appointments.customerId)).innerJoin(staff, eq(staff.id, appointments.staffId))
    .where(eq(appointments.id, appointmentId));
  if (!row) return null;
  const items = await db.select().from(appointmentItems).where(eq(appointmentItems.appointmentId, appointmentId)).orderBy(asc(appointmentItems.position));
  return { ...row, items };
}
type Context = NonNullable<Awaited<ReturnType<typeof loadContext>>>;

/** An email about something that is no longer true is worse than none. */
function outdated(kind: EmailKind, { appointment }: Context, now: number): boolean {
  if (kind.startsWith("salon-")) return false;
  const { status, startAt } = appointment;
  if (kind === "cancelled") return status !== "cancelled";
  if (kind === "pending") return status !== "pending";
  if (kind === "rescheduled") return (status !== "confirmed" && status !== "pending") || startAt.getTime() < now;
  return status !== "confirmed" || startAt.getTime() < now;
}

export async function getTemplate(db: Db, key: TemplateKey): Promise<{ subject: string; body: string }> {
  return (await db.query.emailTemplates.findFirst({ where: eq(emailTemplates.key, key) })) ?? TEMPLATES[key];
}

/** Links always work: if the signing secret changed, the appointment adopts the new token. */
async function linkFor(db: Db, appointment: Context["appointment"], secret: string, siteUrl: string): Promise<string> {
  const token = await appointmentToken(secret, appointment.id);
  const hash = await hashToken(token);
  if (appointment.manageTokenHash !== hash) await db.update(appointments).set({ manageTokenHash: hash }).where(eq(appointments.id, appointment.id));
  return `${siteUrl}/cita/${token}`;
}

export type EmailConfig = { secret: string; siteUrl: string };

/** Notices for the salon are plain text without placeholders. */
const noticeHtml = (text: string, name: string, siteUrl: string) => toHtml(text, { negocio: name } as Values, siteUrl);

async function composeEventNotice(db: Db, logId: string, requestId: string, { siteUrl }: EmailConfig): Promise<EmailMessage | null> {
  const [[row], business] = await Promise.all([
    db.select({ event: eventRequests, customer: customers }).from(eventRequests)
      .innerJoin(customers, eq(customers.id, eventRequests.customerId)).where(eq(eventRequests.id, requestId)),
    getSettings(db, "business"),
  ]);
  if (!row || !business.email) return null;
  const { event, customer } = row;
  const date = event.eventDate ? formatFullDay(event.eventDate) : "fecha por decidir";
  const text = [
    SALON_NOTICES["salon-event"],
    [`${EVENT_NAMES[event.kind]}, ${date}`, event.place && `Lugar: ${event.place}`, event.people && `Personas: ${event.people}`].filter(Boolean).join("\n"),
    [customer.name, customer.phone, customer.email].filter(Boolean).join("\n"),
    event.message, `${siteUrl}/admin/eventos`,
  ].filter(Boolean).join("\n\n");
  return {
    id: logId, to: business.email, subject: `${EVENT_NAMES[event.kind]}: ${customer.name}, ${date}`, text, html: noticeHtml(text, business.name, siteUrl),
    ...(customer.email ? { replyTo: customer.email } : {}),
  };
}

async function compose(db: Db, log: { id: string; createdAt: Date }, kind: EmailKind, context: Context, config: EmailConfig): Promise<EmailMessage | null> {
  const { appointment, customer, staffName, items } = context;
  const business = await getSettings(db, "business");
  const start = appointment.startAt.getTime();
  const services = items.map((i) => [i.name, ...i.extras.map((e) => e.name.toLowerCase())].join(", ")).join(" + ");
  const address = `${business.street}, ${business.postalCode} ${business.city}`;

  if (kind in SALON_NOTICES) {
    if (!business.email) return null;
    const title = SALON_NOTICES[kind as SalonNotice];
    const text = `${title}\n\n${customer.name}\n${formatLongDate(start)}, ${formatTime(start)}\n${services}\nCon ${staffName}\n${customer.phone ?? ""}${appointment.notes ? `\nNota: ${appointment.notes}` : ""}\n\n${config.siteUrl}/admin/reservas/${appointment.id}`;
    return { id: log.id, to: business.email, subject: `${title}: ${customer.name}, ${formatLongDate(start)}, ${formatTime(start)}`, text, html: noticeHtml(text, business.name, config.siteUrl) };
  }

  if (!customer.email) return null;
  const { subject, body } = await getTemplate(db, kind as TemplateKey);
  const values: Values = {
    nombre: customer.name, fecha: formatLongDate(start), hora: formatTime(start), servicios: services, profesional: staffName,
    precio: formatPrice(appointment.priceCents, appointment.priceIsFrom), negocio: business.name, direccion: address,
    telefono: formatPhone(business.phone), enlace: await linkFor(db, appointment, config.secret, config.siteUrl),
  };
  const event = {
    id: appointment.id, start, end: appointment.endAt.getTime(), title: `Cita en ${business.name}`, location: address,
    description: `${services}\nCon ${staffName}\n${values.enlace}`, stamp: log.createdAt.getTime(),
    sequence: Math.max(0, Math.floor((log.createdAt.getTime() - appointment.createdAt.getTime()) / 1000)),
  };
  return {
    id: log.id, to: customer.email, subject: fill(subject, values), text: fill(body, values), html: toHtml(body, values, config.siteUrl),
    ...(business.email ? { replyTo: business.email } : {}),
    ...(kind === "pending" || kind === "reminder" ? {} : { attachments: [{ filename: "cita.ics", content: toIcs({ ...event, cancelled: kind === "cancelled" }) }] }),
  };
}

/** Sends everything due. Safe to run several times at once: each email is claimed first. */
export async function deliverEmails(db: Db, sender: EmailSender, config: EmailConfig, now = Date.now()): Promise<void> {
  const open = and(inArray(emailLog.status, ["queued", "sending", "failed"]), isNotNull(emailLog.nextAttemptAt), lte(emailLog.nextAttemptAt, new Date(now)));
  const due = await db.select({ id: emailLog.id }).from(emailLog).where(open).orderBy(asc(emailLog.createdAt)).limit(25);
  for (const { id } of due) {
    // The claim expires, so an email is retried if the server stops half way.
    const [log] = await db.update(emailLog).set({ status: "sending", attempts: sql`${emailLog.attempts} + 1`, nextAttemptAt: new Date(now + HOUR / 6) })
      .where(and(eq(emailLog.id, id), open)).returning();
    if (!log) continue;
    try {
      const kind = log.template as EmailKind;
      const context = log.appointmentId ? await loadContext(db, log.appointmentId) : null;
      const message = log.eventRequestId ? await composeEventNotice(db, id, log.eventRequestId, config)
        : context && !outdated(kind, context, now) ? await compose(db, log, kind, context, config) : null;
      if (message) await sender.send(message);
      await db.update(emailLog).set({ status: message ? sender.outcome : "skipped", nextAttemptAt: null, error: null }).where(eq(emailLog.id, id));
    } catch (error) {
      const retry = log.attempts < MAX_ATTEMPTS ? new Date(now + (HOUR / 12) * 2 ** log.attempts) : null; // 10, 20, 40… minutes
      await db.update(emailLog).set({ status: "failed", nextAttemptAt: retry, error: String(error).slice(0, 200) }).where(eq(emailLog.id, id));
    }
  }
}

/**
 * Queues one reminder per appointment and time. Skips visits booked less than a day
 * ahead, whose confirmation has just arrived, and anything about to start.
 */
export async function queueReminders(db: Db, now = Date.now()): Promise<number> {
  const due = await db.select({ id: appointments.id, startAt: appointments.startAt }).from(appointments).where(and(
    eq(appointments.status, "confirmed"), gt(appointments.startAt, new Date(now + 2 * HOUR)), lte(appointments.startAt, new Date(now + 24 * HOUR)),
    lt(appointments.createdAt, sql`${appointments.startAt} - ${24 * HOUR}`),
    sql`NOT EXISTS (SELECT 1 FROM email_log l WHERE l.dedupe_key = ${appointments.id} || ':reminder:' || ${appointments.startAt})`,
  )).orderBy(asc(appointments.startAt)).limit(100);
  for (const { id, startAt } of due) await queueEmail(db, id, "reminder", String(startAt.getTime()));
  return due.length;
}

/** Old delivery records are of no use and link people to dates. Returns their ids. */
export async function forgetOldEmails(db: Db, now = Date.now()): Promise<string[]> {
  const gone = await db.delete(emailLog).where(lt(emailLog.createdAt, new Date(now - 180 * 24 * HOUR))).returning({ id: emailLog.id });
  return gone.map((e) => e.id);
}

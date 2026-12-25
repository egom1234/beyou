import "server-only";
import { and, asc, count, desc, eq, gt, inArray, isNull, or, sql } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/db/client";
import { appointments, auditLog, colorFormulas, consents, customers, emailLog, eventRequests, users, waitlist } from "@/db/schema";
import { type Actor, assertCan } from "@/lib/auth/permissions";
import { normalizePhone } from "@/lib/booking/contact";
import { PRIVACY_VERSION } from "@/lib/privacy";
import { audit, containsText, PanelError, writeAll } from "./core";

export const customerSchema = z.object({
  name: z.string().trim().min(2, "Escribe el nombre.").max(80),
  phone: z.string().trim().transform((value, ctx) => {
    if (value === "") return null;
    const phone = normalizePhone(value);
    if (!phone) ctx.addIssue({ code: "custom", message: "El teléfono no es válido." });
    return phone;
  }),
  email: z.string().trim().toLowerCase().max(200).transform((v) => v || null).pipe(z.email("El email no es válido.").nullable()),
  notes: z.string().trim().max(2000).default(""),
});
export type CustomerInput = z.output<typeof customerSchema>;

export function insertCustomer(db: Db, actor: Actor, input: CustomerInput) {
  assertCan(actor, "customers:manage");
  const id = crypto.randomUUID();
  return { id, writes: [db.insert(customers).values({ id, ...input }), audit(db, actor, "customer", id, "create")] };
}
export async function createCustomer(db: Db, actor: Actor, input: CustomerInput): Promise<string> {
  const { id, writes } = insertCustomer(db, actor, input);
  await writeAll(db, writes);
  return id;
}

export async function searchCustomers(db: Db, actor: Actor, search: string, limit = 50, offset = 0) {
  assertCan(actor, "customers:manage");
  const digits = search.replace(/\D/g, "");
  const where = and(isNull(customers.anonymizedAt), search ? or(
    containsText(customers.name, search), containsText(customers.email, search),
    digits.length >= 3 ? sql`instr(${customers.phone}, ${digits}) > 0` : undefined,
  ) : undefined);
  const [rows, [total]] = await db.batch([
    db.select({ id: customers.id, name: customers.name, phone: customers.phone, email: customers.email }).from(customers)
      .where(where).orderBy(asc(sql`lower(${customers.name})`), asc(customers.id)).limit(limit).offset(offset),
    db.select({ n: count() }).from(customers).where(where),
  ]);
  return { rows, total: total?.n ?? 0 };
}

export async function getCustomer(db: Db, actor: Actor, id: string) {
  assertCan(actor, "customers:manage");
  const customer = await db.query.customers.findFirst({ where: eq(customers.id, id) });
  if (!customer) return null;
  const [totals, formulas, [marketing], duplicates] = await db.batch([
    db.select({ status: appointments.status, n: count(), cents: sql<number>`sum(${appointments.priceCents})` })
      .from(appointments).where(eq(appointments.customerId, id)).groupBy(appointments.status),
    db.select({ id: colorFormulas.id, formula: colorFormulas.formula, createdAt: colorFormulas.createdAt, author: users.name })
      .from(colorFormulas).leftJoin(users, eq(users.id, colorFormulas.createdBy))
      .where(eq(colorFormulas.customerId, id)).orderBy(desc(colorFormulas.createdAt)),
    db.select().from(consents).where(and(eq(consents.customerId, id), eq(consents.kind, "marketing"))).orderBy(desc(consents.at)).limit(1),
    db.select({ id: customers.id, name: customers.name, phone: customers.phone, email: customers.email }).from(customers)
      .where(and(sql`${customers.id} <> ${id}`, isNull(customers.anonymizedAt), or(
        customer.phone ? eq(customers.phone, customer.phone) : undefined,
        customer.email ? eq(customers.email, customer.email) : undefined,
        sql`(${customers.name} = ${customer.name} AND ${customers.name} <> '')`,
      ))).limit(10),
  ]);
  const of = (status: string) => totals.find((t) => t.status === status);
  return {
    customer, formulas, duplicates, marketing: marketing?.granted ?? false,
    visits: of("completed")?.n ?? 0, spentCents: of("completed")?.cents ?? 0,
    noShows: of("no_show")?.n ?? 0, cancellations: of("cancelled")?.n ?? 0,
  };
}

async function requireCustomer(db: Db, actor: Actor, id: string) {
  assertCan(actor, "customers:manage");
  const customer = await db.query.customers.findFirst({ where: and(eq(customers.id, id), isNull(customers.anonymizedAt)) });
  if (!customer) throw new PanelError("Este cliente ya no existe.");
  return customer;
}

export async function updateCustomer(db: Db, actor: Actor, id: string, input: CustomerInput): Promise<void> {
  const before = await requireCustomer(db, actor, id);
  const fields = (["name", "phone", "email", "notes"] as const).filter((key) => before[key] !== input[key]);
  if (fields.length === 0) return;
  await writeAll(db, [db.update(customers).set(input).where(eq(customers.id, id)), audit(db, actor, "customer", id, "edit", { fields })]);
}

export async function setMarketing(db: Db, actor: Actor, id: string, granted: boolean): Promise<void> {
  await requireCustomer(db, actor, id);
  await writeAll(db, [
    db.insert(consents).values({ customerId: id, kind: "marketing", granted, textVersion: PRIVACY_VERSION, at: new Date() }),
    audit(db, actor, "customer", id, granted ? "marketing-on" : "marketing-off"),
  ]);
}

export async function addFormula(db: Db, actor: Actor, id: string, formula: string): Promise<void> {
  await requireCustomer(db, actor, id);
  const text = formula.trim();
  if (!text || text.length > 1000) throw new PanelError("Escribe la fórmula (máximo 1000 caracteres).");
  await writeAll(db, [
    db.insert(colorFormulas).values({ customerId: id, formula: text, createdBy: actor.id }),
    audit(db, actor, "customer", id, "formula-add"),
  ]);
}
export async function deleteFormula(db: Db, actor: Actor, id: string, formulaId: string): Promise<void> {
  await requireCustomer(db, actor, id);
  await writeAll(db, [
    db.delete(colorFormulas).where(and(eq(colorFormulas.id, formulaId), eq(colorFormulas.customerId, id))),
    audit(db, actor, "customer", id, "formula-delete"),
  ]);
}

/** Moves everything from the duplicate to the customer being kept, then deletes the duplicate. */
export async function mergeCustomers(db: Db, actor: Actor, keepId: string, duplicateId: string): Promise<void> {
  if (keepId === duplicateId) throw new PanelError("Elige dos clientes distintos.");
  const keep = await requireCustomer(db, actor, keepId);
  const duplicate = await requireCustomer(db, actor, duplicateId);
  await writeAll(db, [
    db.update(appointments).set({ customerId: keepId }).where(eq(appointments.customerId, duplicateId)),
    db.update(consents).set({ customerId: keepId }).where(eq(consents.customerId, duplicateId)),
    db.update(colorFormulas).set({ customerId: keepId }).where(eq(colorFormulas.customerId, duplicateId)),
    db.update(waitlist).set({ customerId: keepId }).where(eq(waitlist.customerId, duplicateId)),
    db.update(eventRequests).set({ customerId: keepId }).where(eq(eventRequests.customerId, duplicateId)),
    db.update(customers).set({
      phone: keep.phone ?? duplicate.phone, email: keep.email ?? duplicate.email,
      notes: [keep.notes, duplicate.notes].filter(Boolean).join("\n"),
    }).where(eq(customers.id, keepId)),
    db.delete(customers).where(eq(customers.id, duplicateId)),
    audit(db, actor, "customer", keepId, "merge", { duplicateId }),
  ]);
}

/** Right to erasure. Past appointments stay, without anything that identifies the person. */
/** Returns the ids of the emails about this person, whose stored copies must go too. */
export async function anonymizeCustomer(db: Db, actor: Actor, id: string): Promise<string[]> {
  await requireCustomer(db, actor, id);
  const [upcoming] = await db.select({ n: count() }).from(appointments).where(and(
    eq(appointments.customerId, id), gt(appointments.endAt, new Date()), inArray(appointments.status, ["pending", "confirmed", "in_progress"]),
  ));
  if (upcoming?.n) throw new PanelError("Tiene citas pendientes. Cancélalas o complétalas antes de eliminar sus datos.");
  const theirs = or(
    inArray(emailLog.appointmentId, db.select({ id: appointments.id }).from(appointments).where(eq(appointments.customerId, id))),
    inArray(emailLog.eventRequestId, db.select({ id: eventRequests.id }).from(eventRequests).where(eq(eventRequests.customerId, id))),
  );
  const emails = await db.select({ id: emailLog.id }).from(emailLog).where(theirs);
  await writeAll(db, [
    db.delete(emailLog).where(theirs),
    db.update(customers).set({ name: "Cliente eliminado", phone: null, email: null, notes: "", anonymizedAt: new Date() }).where(eq(customers.id, id)),
    db.update(appointments).set({ notes: "", internalNotes: "", manageTokenHash: null }).where(eq(appointments.customerId, id)),
    db.delete(colorFormulas).where(eq(colorFormulas.customerId, id)),
    db.delete(consents).where(eq(consents.customerId, id)),
    db.delete(waitlist).where(eq(waitlist.customerId, id)),
    db.delete(eventRequests).where(eq(eventRequests.customerId, id)),
    audit(db, actor, "customer", id, "anonymize"),
  ]);
  return emails.map((e) => e.id);
}

/** Everything held about one person, for access and portability requests. */
export async function exportCustomer(db: Db, actor: Actor, id: string) {
  const customer = await requireCustomer(db, actor, id);
  const [visits, given, formulas, waiting, events] = await db.batch([
    db.select({
      startAt: appointments.startAt, status: appointments.status, priceCents: appointments.priceCents,
      notes: appointments.notes, internalNotes: appointments.internalNotes,
      services: sql<string>`(SELECT group_concat(name, ' + ') FROM appointment_items WHERE appointment_id = "appointments"."id")`,
    }).from(appointments).where(eq(appointments.customerId, id)).orderBy(asc(appointments.startAt)),
    db.select().from(consents).where(eq(consents.customerId, id)),
    db.select({ formula: colorFormulas.formula, createdAt: colorFormulas.createdAt }).from(colorFormulas).where(eq(colorFormulas.customerId, id)),
    db.select().from(waitlist).where(eq(waitlist.customerId, id)),
    db.select().from(eventRequests).where(eq(eventRequests.customerId, id)),
    db.insert(auditLog).values({ actor: "user", userId: actor.id, entity: "customer", entityId: id, action: "export", changes: {} }),
  ]);
  return { customer, appointments: visits, consents: given, colorFormulas: formulas, waitlist: waiting, eventRequests: events };
}

/** Quotes a CSV cell and stops spreadsheets from running it as a formula. */
export function csvCell(value: string | number | null): string {
  const text = String(value ?? "");
  const safe = /^[=+\-@\t\r]/.test(text) && !/^\+\d+$/.test(text) ? `'${text}` : text;
  return `"${safe.replaceAll('"', '""')}"`;
}

/** Semicolons and a BOM, so Spanish Excel opens it correctly. */
export async function customersCsv(db: Db, actor: Actor): Promise<string> {
  assertCan(actor, "customers:manage");
  const total = (status: string, what: string) =>
    sql<number>`(SELECT ${sql.raw(what)} FROM appointments a WHERE a.customer_id = "customers"."id" AND a.status = ${status})`;
  const [rows] = await db.batch([
    db.select({
      name: customers.name, phone: customers.phone, email: customers.email, notes: customers.notes,
      visits: total("completed", "count(*)"), cents: total("completed", "coalesce(sum(a.price_cents), 0)"), noShows: total("no_show", "count(*)"),
      marketing: sql<number>`coalesce((SELECT granted FROM consents c WHERE c.customer_id = "customers"."id" AND c.kind = 'marketing' ORDER BY c.at DESC LIMIT 1), 0)`,
    }).from(customers).where(isNull(customers.anonymizedAt)).orderBy(asc(customers.name)),
    audit(db, actor, "customer", "all", "export"),
  ]);
  const lines = rows.map((r) => [
    r.name, r.phone, r.email, r.visits, (r.cents / 100).toFixed(2).replace(".", ","), r.noShows, r.marketing ? "Sí" : "No", r.notes,
  ]);
  return `\uFEFF${[["Nombre", "Teléfono", "Email", "Visitas", "Gasto (€)", "Ausencias", "Acepta novedades", "Notas"], ...lines]
    .map((line) => line.map(csvCell).join(";")).join("\r\n")}\r\n`;
}

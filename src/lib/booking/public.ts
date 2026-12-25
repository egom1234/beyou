import "server-only";
import { and, count, eq, gt, inArray, isNull, sql } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import type { Db } from "@/db/client";
import { appointments, auditLog, consents, customers, waitlist } from "@/db/schema";
import { PRIVACY_VERSION } from "@/lib/privacy";
import { bookOnline } from "./book";
import type { Contact } from "./contact";
import { BookingError } from "./errors";
import { loadPlan, type ServiceSelection } from "./load";
import { queueEmail } from "@/lib/email/queue";
import { getSettings } from "@/lib/settings";
import { appointmentToken, hashToken } from "./token";

const MAX_UPCOMING_PER_PHONE = 5;

/**
 * Reuses a customer only when name, phone and email all match, and never edits the
 * stored record: anyone can type somebody else's phone. Staff merge duplicates.
 */
export async function customerWrites(db: Db, contact: Contact, now: number) {
  const existing = await db.query.customers.findFirst({
    where: and(
      eq(customers.phone, contact.phone), eq(customers.email, contact.email),
      sql`lower(${customers.name}) = lower(${contact.name})`, isNull(customers.anonymizedAt),
    ),
  });
  const customerId = existing?.id ?? crypto.randomUUID();
  const consent = (kind: "privacy" | "marketing") =>
    db.insert(consents).values({ customerId, kind, granted: true, textVersion: PRIVACY_VERSION, at: new Date(now) });
  const writes = (): BatchItem<"sqlite">[] => [
    ...(existing ? [] : [db.insert(customers).values({ id: customerId, name: contact.name, phone: contact.phone, email: contact.email })]),
    consent("privacy"),
    // An unticked box is not a withdrawal of consent given earlier.
    ...(contact.marketing ? [consent("marketing")] : []),
  ];
  return { customerId, writes };
}

export type PublicBooking = { selection: ServiceSelection[]; staffId: string | null; start: number; contact: Contact };

/** Returns the secret for the customer's link. Only its hash is stored. */
export async function createPublicBooking(db: Db, secret: string, request: PublicBooking, now = Date.now()): Promise<{ id: string; token: string }> {
  const { contact } = request;
  const [upcoming] = await db.select({ n: count() }).from(appointments)
    .innerJoin(customers, eq(customers.id, appointments.customerId))
    .where(and(eq(customers.phone, contact.phone), gt(appointments.startAt, new Date(now)), inArray(appointments.status, ["pending", "confirmed"])));
  if ((upcoming?.n ?? 0) >= MAX_UPCOMING_PER_PHONE) throw new BookingError("TOO_MANY");

  const { customerId, writes } = await customerWrites(db, contact, now);
  const id = crypto.randomUUID();
  const [token, { autoConfirm }] = await Promise.all([appointmentToken(secret, id), getSettings(db, "booking")]);
  await bookOnline(db, {
    id, customerId, selection: request.selection, staffId: request.staffId, start: request.start,
    notes: contact.notes, manageTokenHash: await hashToken(token),
    alongside: () => ({
      before: writes(),
      after: [
        db.insert(auditLog).values({ actor: "customer", entity: "appointment", entityId: id, action: "create", changes: { start: request.start } }),
        queueEmail(db, id, autoConfirm ? "confirmation" : "pending"),
        queueEmail(db, id, "salon-new"),
      ],
    }),
  }, now);
  return { id, token };
}

export type WaitlistRequest = { selection: ServiceSelection[]; staffId: string | null; fromDate: string; toDate: string; contact: Contact };

export async function joinWaitlist(db: Db, request: WaitlistRequest, now = Date.now()): Promise<void> {
  const plan = await loadPlan(db, request.selection); // rejects unknown services
  const { customerId, writes } = await customerWrites(db, request.contact, now);
  const id = crypto.randomUUID();
  const statements = [
    ...writes(),
    db.insert(waitlist).values({
      id, customerId, staffId: request.staffId, serviceIds: plan.items.map((i) => i.serviceId),
      fromDate: request.fromDate, toDate: request.toDate, notes: request.contact.notes,
    }),
    db.insert(auditLog).values({ actor: "customer", entity: "waitlist", entityId: id, action: "create", changes: {} }),
  ];
  await db.batch(statements as [BatchItem<"sqlite">, ...BatchItem<"sqlite">[]]);
}

import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { auditLog, customers, emailLog, eventRequests, settings, users } from "@/db/schema";
import type { Actor } from "@/lib/auth/permissions";
import { requestEvent } from "@/lib/booking/event-request";
import { deliverEmails } from "@/lib/email/queue";
import type { EmailMessage } from "@/lib/email/sender";
import { eventErrors, eventSchema } from "@/lib/events";
import { anonymizeCustomer, exportCustomer, mergeCustomers } from "@/lib/panel/customers";
import { listEvents, setEventStatus } from "@/lib/panel/events";
import { businessSettings } from "@/lib/settings/schema";
import { createTestDb } from "./helpers";

let t: Awaited<ReturnType<typeof createTestDb>>;
let sent: EmailMessage[] = [];
const admin: Actor = { id: "admin", name: "Admin", email: "admin@example.com", role: "admin", staffId: null };
const contact = { name: "Nora", phone: "+34612345678", email: "nora@example.com", notes: "Recogido con <flores>", privacy: true as const, marketing: false };
const wedding = { kind: "wedding" as const, date: "2030-06-15", place: "Masía", people: 5 };
const deliver = () => deliverEmails(t.db, { outcome: "sent", send: async (m) => { sent.push(m); } }, { secret: "s", siteUrl: "https://example.com" });
const salonEmail = (email: string) => t.db.update(settings).set({ value: businessSettings.parse({ email }) }).where(eq(settings.key, "business"));

beforeAll(async () => {
  t = await createTestDb();
  await t.db.insert(users).values({ id: "admin", name: "Admin", email: "admin@example.com", passwordHash: "x", role: "admin" });
});
afterAll(() => t.dispose());
beforeEach(async () => {
  sent = [];
  await t.db.delete(emailLog);
  await t.db.delete(customers);
  await t.db.delete(auditLog);
  await salonEmail("");
});

describe("event requests", () => {
  it("tells the salon, which can reply to the customer", async () => {
    await salonEmail("salon@example.com");
    await requestEvent(t.db, wedding, contact);
    await deliver();
    await deliver();
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ to: "salon@example.com", replyTo: "nora@example.com", subject: "Boda: Nora, sábado, 15 de junio de 2030" });
    for (const detail of ["Masía", "Personas: 5", "+34612345678", "<flores>", "https://example.com/admin/eventos"]) expect(sent[0]!.text).toContain(detail);
    expect(sent[0]!.html).not.toContain("<flores>");
  });
  it("is kept in the panel even when the salon has no address", async () => {
    const id = await requestEvent(t.db, { kind: "other", date: null, place: "", people: null }, contact);
    await deliver();
    expect(sent).toEqual([]);
    expect(await listEvents(t.db, admin, { onlyNew: true })).toMatchObject([{ id, customerName: "Nora", eventDate: null }]);
    await setEventStatus(t.db, admin, id, "contacted");
    expect(await listEvents(t.db, admin, { onlyNew: true })).toEqual([]);
    expect(await listEvents(t.db, admin)).toMatchObject([{ status: "contacted" }]);
  });
  it("follows the customer when merged, exported and erased", async () => {
    await requestEvent(t.db, wedding, contact);
    const [duplicate] = await t.db.select().from(customers);
    await t.db.insert(customers).values({ id: "keep", name: "Nora N." });
    await mergeCustomers(t.db, admin, "keep", duplicate!.id);
    expect((await exportCustomer(t.db, admin, "keep")).eventRequests).toMatchObject([{ place: "Masía" }]);
    expect(await anonymizeCustomer(t.db, admin, "keep")).toHaveLength(1); // its stored email goes too
    expect(await t.db.select().from(eventRequests)).toEqual([]);
    expect(await t.db.select().from(emailLog)).toEqual([]);
  });
  it("keeps the email record when only the request disappears", async () => {
    await requestEvent(t.db, wedding, contact);
    await t.db.delete(eventRequests);
    expect(await t.db.select().from(emailLog)).toMatchObject([{ eventRequestId: null }]);
    await deliver();
    expect(await t.db.select().from(emailLog)).toMatchObject([{ status: "skipped" }]);
  });
});

describe("event form", () => {
  const blank = { kind: "communion", date: "", place: " ", people: "" };
  const wrong = (over: object) => eventErrors(eventSchema.safeParse({ ...blank, ...over }).error!);
  it("needs only the kind", () => {
    expect(eventSchema.parse(blank)).toEqual({ kind: "communion", date: null, place: "", people: null });
  });
  it("explains each mistake", () => {
    expect(wrong({ kind: "" })).toEqual({ kind: "Elige el tipo de evento." });
    expect(wrong({ date: "2020-01-01" })).toEqual({ date: "Esa fecha ya ha pasado." });
    expect(wrong({ date: "mañana" })).toEqual({ date: "Escribe una fecha válida." });
    for (const people of ["0", "-1", "2.5", "x"]) expect(wrong({ people })).toEqual({ people: "Escribe un número, por ejemplo 4." });
  });
});

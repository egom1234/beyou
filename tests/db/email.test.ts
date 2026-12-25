import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { appointments, customers, emailLog, emailTemplates, settings, users } from "@/db/schema";
import type { Actor } from "@/lib/auth/permissions";
import { cancelByCustomer, findByToken, rescheduleByCustomer } from "@/lib/booking/manage";
import { createPublicBooking } from "@/lib/booking/public";
import { localToUtc } from "@/lib/booking/time";
import { deliverEmails, forgetOldEmails, queueReminders } from "@/lib/email/queue";
import { type EmailMessage, ResendSender } from "@/lib/email/sender";
import * as agenda from "@/lib/panel/agenda";
import { anonymizeCustomer } from "@/lib/panel/customers";
import * as emails from "@/lib/panel/emails";
import { bookingSettings, businessSettings } from "@/lib/settings/schema";
import { createTestDb } from "./helpers";

let t: Awaited<ReturnType<typeof createTestDb>>;
let sent: EmailMessage[] = [];
const sender = { outcome: "sent" as const, send: async (message: EmailMessage) => { sent.push(message); } };
const config = { secret: "secret", siteUrl: "https://example.com" };
const HOUR = 3_600_000;
const NOW = localToUtc("2027-02-01", 600); // Monday
const START = localToUtc("2027-02-04", 600);
const admin: Actor = { id: "admin", name: "Admin", email: "admin@example.com", role: "admin", staffId: null };
const contact = { name: "Ana", phone: "+34612345678", email: "ana@example.com", notes: "", privacy: true as const, marketing: false };
const book = (start = START) => createPublicBooking(t.db, "secret", { selection: [{ serviceId: "corte-mujer", extraIds: [] }], staffId: "profesional-1", start, contact }, NOW);
const deliver = (now = NOW) => deliverEmails(t.db, sender, config, now);
const log = () => t.db.select().from(emailLog);

beforeAll(async () => {
  t = await createTestDb();
  await t.db.insert(users).values({ id: "admin", name: "Admin", email: "admin@example.com", passwordHash: "x", role: "admin" });
});
afterAll(() => t.dispose());
beforeEach(async () => {
  sent = [];
  await t.db.delete(emailLog);
  await t.db.delete(appointments);
  await t.db.delete(customers);
  await t.db.delete(emailTemplates);
  await t.db.update(settings).set({ value: bookingSettings.parse({}) }).where(eq(settings.key, "booking"));
});

describe("customer emails", () => {
  it("confirms with a working link and a calendar file, once, even when run twice at the same time", async () => {
    const { id, token } = await book();
    await Promise.all([deliver(), deliver()]);
    await deliver();
    expect(sent).toHaveLength(1); // the salon has no address yet
    expect(sent[0]).toMatchObject({ to: "ana@example.com", subject: "Tu cita en Be you. el jueves, 4 de febrero" });
    expect(sent[0]!.text).toContain(`https://example.com/cita/${token}`);
    expect(sent[0]!.attachments![0]!.content).toContain(`UID:${id}@beyou`);
  });
  it("queues nothing when the booking fails", async () => {
    await book();
    await t.db.delete(emailLog);
    await expect(book()).rejects.toMatchObject({ code: "SLOT_TAKEN" });
    expect(await log()).toEqual([]);
  });
  it("tells about moves and cancellations, but skips what is no longer true", async () => {
    const { token } = await book();
    await rescheduleByCustomer(t.db, token, START + HOUR, NOW);
    await cancelByCustomer(t.db, token, NOW);
    await deliver();
    expect(sent.map((m) => m.subject)).toEqual(["Tu cita en Be you. se ha cancelado"]);
    expect(sent[0]!.attachments![0]!.content).toContain("METHOD:CANCEL");
  });
  it("asks to wait when bookings need approval, and confirms on approval", async () => {
    await t.db.update(settings).set({ value: { ...bookingSettings.parse({}), autoConfirm: false } }).where(eq(settings.key, "booking"));
    const { id } = await book();
    await deliver();
    await agenda.setStatus(t.db, admin, id, "confirmed");
    await deliver();
    expect(sent.map((m) => m.subject)).toEqual(["Hemos recibido tu petición de cita en Be you.", "Tu cita en Be you. el jueves, 4 de febrero"]);
  });
  it("notifies panel changes only when asked, with a link that works", async () => {
    await t.db.insert(customers).values({ id: "c1", name: "Eva", email: "eva@example.com" });
    const result = await agenda.createAppointment(t.db, admin, {
      customer: { id: "c1" }, selection: [{ serviceId: "corte-mujer", extraIds: [] }], staffId: "profesional-1", start: START, notes: "", override: false, notify: true,
    });
    if (!result.saved) throw new Error(result.reason);
    await deliver();
    await agenda.editAppointment(t.db, admin, result.id, { start: START + HOUR, override: false, notify: false });
    await deliver();
    expect(sent).toHaveLength(1);
    const token = /cita\/([\w-]{43})/.exec(sent[0]!.text)![1]!;
    expect((await findByToken(t.db, token))?.appointment.id).toBe(result.id);
    await agenda.editAppointment(t.db, admin, result.id, { start: START, override: false, notify: true });
    await deliver();
    expect(sent[1]!.subject).toContain("ha cambiado");
  });
  it("tells the salon once it has an address", async () => {
    const [row] = await t.db.select().from(settings).where(eq(settings.key, "business"));
    await t.db.update(settings).set({ value: businessSettings.parse({ ...(row!.value as object), email: "salon@example.com" }) }).where(eq(settings.key, "business"));
    await book();
    await deliver();
    await t.db.update(settings).set({ value: row!.value }).where(eq(settings.key, "business"));
    expect(sent.map((m) => m.to).sort()).toEqual(["ana@example.com", "salon@example.com"]);
    expect(sent.find((m) => m.to === "ana@example.com")!.replyTo).toBe("salon@example.com");
  });
});

describe("retries", () => {
  it("tries again later with the same id, and gives up in the end", async () => {
    await book();
    await t.db.delete(emailLog).where(eq(emailLog.template, "salon-new"));
    const ids: string[] = [];
    const broken = { outcome: "sent" as const, send: async (m: EmailMessage) => { ids.push(m.id); throw new Error("Resend 500"); } };
    await deliverEmails(t.db, broken, config, NOW);
    await deliverEmails(t.db, broken, config, NOW + 60_000); // too soon
    expect(ids).toHaveLength(1);
    expect((await log())[0]).toMatchObject({ status: "failed", error: "Error: Resend 500" });
    for (let i = 1; i < 12; i++) await deliverEmails(t.db, broken, config, NOW + i * 6 * HOUR);
    expect(ids).toHaveLength(6);
    expect(new Set(ids).size).toBe(1);
    expect((await log())[0]!.nextAttemptAt).toBeNull();
  });
});

describe("reminders", () => {
  it("go out once, a day before, and again only if the time changes", async () => {
    const { token } = await book();
    await deliver();
    sent = [];
    expect(await queueReminders(t.db, START - 25 * HOUR)).toBe(0);
    expect(await queueReminders(t.db, START - 24 * HOUR)).toBe(1);
    expect(await queueReminders(t.db, START - 23 * HOUR)).toBe(0);
    await deliver(START - 23 * HOUR);
    expect(sent.map((m) => m.subject)).toEqual(["Recordatorio: jueves, 4 de febrero a las 10:00, tu cita en Be you."]);
    await rescheduleByCustomer(t.db, token, START + 24 * HOUR, NOW);
    expect(await queueReminders(t.db, START)).toBe(1);
  });
  it("skip last-minute bookings and cancelled visits", async () => {
    const { id, token } = await book();
    await t.db.update(appointments).set({ createdAt: new Date(START - 20 * HOUR) }).where(eq(appointments.id, id));
    expect(await queueReminders(t.db, START - 19 * HOUR)).toBe(0);
    await t.db.update(appointments).set({ createdAt: new Date(NOW) }).where(eq(appointments.id, id));
    await cancelByCustomer(t.db, token, NOW);
    expect(await queueReminders(t.db, START - 19 * HOUR)).toBe(0);
  });
});

describe("panel", () => {
  it("edits, tests and restores a text", async () => {
    const parse = (subject: string, body: string) => emails.templateSchema.safeParse({ subject, body });
    expect(parse("Hola {nombre}", "Cita {hora}").success).toBe(true);
    expect(parse("Hola {apellido}", "x").success).toBe(false);
    expect(parse("{enlace}", "x").success).toBe(false);
    await emails.saveTemplate(t.db, admin, "confirmation", { subject: "Hola {nombre}", body: "Nos vemos a las {hora}" });
    await book();
    await deliver();
    expect(sent[0]).toMatchObject({ subject: "Hola Ana", text: "Nos vemos a las 10:00" });
    await emails.sendTest(t.db, admin, sender, "https://example.com", "confirmation");
    expect(sent[1]).toMatchObject({ to: "admin@example.com", subject: "[Prueba] Hola Admin" });
    await emails.resetTemplate(t.db, admin, "confirmation");
    expect((await emails.listTemplates(t.db, admin))[0]!.edited).toBe(false);
  });
  it("is for administrators only", async () => {
    const reception: Actor = { ...admin, role: "reception" };
    await expect(emails.listTemplates(t.db, reception)).rejects.toThrow();
    await expect(emails.listEmails(t.db, reception)).rejects.toThrow();
    await expect(emails.sendTest(t.db, reception, sender, "", "reminder")).rejects.toThrow();
    await expect(emails.resetTemplate(t.db, reception, "reminder")).rejects.toThrow();
  });
  it("forgets emails with the customer, and old ones", async () => {
    const { id } = await book();
    const [customer] = await t.db.select().from(customers);
    await agenda.setStatus(t.db, admin, id, "completed");
    expect(await anonymizeCustomer(t.db, admin, customer!.id)).toHaveLength(2);
    expect(await log()).toEqual([]);
    await book(START + 24 * HOUR);
    expect(await forgetOldEmails(t.db, Date.now())).toEqual([]);
    expect(await forgetOldEmails(t.db, Date.now() + 181 * 24 * HOUR)).toHaveLength(2);
  });
});

describe("Resend", () => {
  const message: EmailMessage = { id: "m1", to: "ana@example.com", subject: "Hola", text: "t", html: "h", attachments: [{ filename: "cita.ics", content: "ñ" }] };
  const answer = (status: number, body: object) => vi.stubGlobal("fetch", vi.fn(async () => Response.json(body, { status })));
  it("sends the idempotency key and base64 attachments", async () => {
    answer(200, { id: "x" });
    await new ResendSender("key", "Be you. <citas@example.com>").send(message);
    const [, init] = vi.mocked(fetch).mock.calls[0]!;
    vi.unstubAllGlobals();
    expect(init!.headers).toMatchObject({ "idempotency-key": "m1", authorization: "Bearer key" });
    expect(JSON.parse(init!.body as string).attachments).toEqual([{ filename: "cita.ics", content: "w7E=" }]);
  });
  it("fails on errors, except when it had already accepted the email", async () => {
    const resend = new ResendSender("key", "x");
    answer(429, { name: "rate_limit_exceeded" });
    await expect(resend.send(message)).rejects.toThrow("Resend 429 rate_limit_exceeded");
    answer(409, { name: "invalid_idempotent_request" });
    await resend.send(message);
    vi.unstubAllGlobals();
  });
});

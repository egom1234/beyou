import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { appointments, auditLog, busyRanges, consents, customers, scheduleExceptions, services, settings, waitlist } from "@/db/schema";
import { cancelByCustomer, findByToken, rescheduleByCustomer, rescheduleWeek } from "@/lib/booking/manage";
import { createPublicBooking, joinWaitlist, type PublicBooking } from "@/lib/booking/public";
import { loadPlan } from "@/lib/booking/load";
import { localToUtc } from "@/lib/booking/time";
import { findWeek } from "@/lib/booking/week";
import { bookingSettings } from "@/lib/settings/schema";
import { createTestDb } from "./helpers";

let t: Awaited<ReturnType<typeof createTestDb>>;
const NOW = localToUtc("2027-02-01", 600); // Monday
const at = (hour: number, date = "2027-02-02") => localToUtc(date, hour * 60);
const LATE = at(10) - 23 * 3_600_000; // inside the 24 h notice
const contact = { name: "Ana", phone: "+34612345678", email: "ana@example.com", notes: "", privacy: true as const, marketing: false };
const selection = [{ serviceId: "corte-mujer", extraIds: [] }];
const book = (over: Partial<PublicBooking> = {}) =>
  createPublicBooking(t.db, "secret", { selection, staffId: "profesional-1", start: at(10), contact, ...over }, NOW);
const only = async () => (await t.db.select().from(appointments))[0]!;

beforeAll(async () => { t = await createTestDb(); });
afterAll(() => t.dispose());
beforeEach(async () => {
  await t.db.delete(appointments);
  await t.db.delete(customers);
  await t.db.delete(scheduleExceptions);
  await t.db.delete(auditLog);
  await t.db.update(settings).set({ value: bookingSettings.parse({}) }).where(eq(settings.key, "booking"));
});

describe("public booking", () => {
  it("stores only the hash of the link and finds the booking with it", async () => {
    const { id, token } = await book();
    expect(JSON.stringify(await only())).not.toContain(token);
    expect((await findByToken(t.db, token))?.appointment.id).toBe(id);
    expect(await findByToken(t.db, "x".repeat(43))).toBeNull();
  });
  it("leaves no customer behind when the slot is lost", async () => {
    await book();
    await expect(book({ contact: { ...contact, name: "Eva", email: "eva@example.com" } })).rejects.toMatchObject({ code: "SLOT_TAKEN" });
    expect(await t.db.select().from(customers)).toHaveLength(1);
  });
  it("reuses an exact match and never edits a stored customer", async () => {
    await book();
    await book({ start: at(11), contact: { ...contact, name: "ANA" } });
    await book({ start: at(12), contact: { ...contact, name: "Otra persona" } });
    expect((await t.db.select().from(customers)).map((c) => c.name).sort()).toEqual(["Ana", "Otra persona"]);
  });
  it("records marketing consent only when ticked", async () => {
    await book();
    expect((await t.db.select().from(consents)).map((c) => c.kind)).toEqual(["privacy"]);
    await book({ start: at(11), contact: { ...contact, marketing: true } });
    expect((await t.db.select().from(consents)).filter((c) => c.kind === "marketing")).toHaveLength(1);
  });
  it("limits upcoming bookings per phone", async () => {
    for (let day = 2; day <= 6; day++) await book({ start: at(10, `2027-02-0${day}`) });
    await expect(book({ start: at(10, "2027-02-09") })).rejects.toMatchObject({ code: "TOO_MANY" });
  });
  it("saves waiting list requests", async () => {
    await joinWaitlist(t.db, { selection, staffId: null, fromDate: "2027-02-02", toDate: "2027-02-09", contact }, NOW);
    expect(await t.db.select().from(waitlist)).toMatchObject([{ serviceIds: ["corte-mujer"], status: "waiting" }]);
  });
});

describe("cancel and move by link", () => {
  it("cancels in time and frees the slot", async () => {
    const { token } = await book();
    await cancelByCustomer(t.db, token, NOW);
    expect(await only()).toMatchObject({ status: "cancelled", cancelledBy: "customer" });
    await book();
    await expect(cancelByCustomer(t.db, token, NOW)).rejects.toMatchObject({ code: "TOO_LATE" });
  });
  it("refuses changes after the deadline", async () => {
    const { token } = await book();
    await expect(cancelByCustomer(t.db, token, LATE)).rejects.toMatchObject({ code: "TOO_LATE" });
    await expect(rescheduleByCustomer(t.db, token, at(12, "2027-02-04"), LATE)).rejects.toMatchObject({ code: "TOO_LATE" });
    expect((await only()).status).toBe("confirmed");
  });
  it("moves the booking, may overlap its own old time and keeps the price", async () => {
    const { token } = await book();
    await t.db.update(services).set({ priceCents: 1 }).where(eq(services.id, "corte-mujer"));
    await rescheduleByCustomer(t.db, token, at(10.5), NOW);
    await t.db.update(services).set({ priceCents: 2800 }).where(eq(services.id, "corte-mujer"));
    expect(await only()).toMatchObject({ startAt: new Date(at(10.5)), priceCents: 2800 });
    expect((await t.db.select().from(busyRanges)).map((r) => r.startAt.getTime())).toEqual([at(10.5)]);
    expect((await t.db.select().from(auditLog)).map((l) => l.action)).toEqual(["create", "reschedule"]);
  });
  it("cannot move onto another booking, and then changes nothing", async () => {
    const { token } = await book();
    await book({ start: at(12) });
    await expect(rescheduleByCustomer(t.db, token, at(12), NOW)).rejects.toMatchObject({ code: "SLOT_TAKEN" });
    expect((await findByToken(t.db, token))?.appointment.startAt.getTime()).toBe(at(10));
  });
  it("offers its own current time when moving", async () => {
    const { token } = await book();
    const week = await rescheduleWeek(t.db, token, "2027-02-02", NOW);
    expect(week.days[0]?.starts).toContain(at(10));
  });
});

describe("week", () => {
  const rules = bookingSettings.parse({});
  it("jumps to the first free date and stops at the booking horizon", async () => {
    const plan = await loadPlan(t.db, selection);
    const closed = { kind: "closed" as const, startAt: new Date(at(0)), endAt: new Date(at(0, "2027-02-05")) };
    await t.db.insert(scheduleExceptions).values(closed);
    const first = await findWeek(t.db, plan, rules, { from: null, staffId: null }, NOW);
    expect(first).toMatchObject({ from: "2027-02-05", hasPrevious: true, hasNext: true });
    const last = await findWeek(t.db, plan, rules, { from: "2028-01-01", staffId: null }, NOW);
    expect(last).toMatchObject({ from: "2027-04-02", hasNext: false });
    expect(last.days.slice(1).every((d) => d.starts.length === 0)).toBe(true);
  });
  it("reports no free time at all", async () => {
    const plan = await loadPlan(t.db, selection);
    const week = await findWeek(t.db, plan, { ...rules, paused: true }, { from: null, staffId: null }, NOW);
    expect(week.days.every((d) => d.starts.length === 0)).toBe(true);
  });
});

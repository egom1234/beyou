import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { appointmentItems, appointments, busyRanges, customers, services, settings, staffServices } from "@/db/schema";
import { bookOnline, type OnlineBooking } from "@/lib/booking/book";
import { localToUtc } from "@/lib/booking/time";
import { bookingSettings } from "@/lib/settings/schema";
import { createTestDb } from "./helpers";

let t: Awaited<ReturnType<typeof createTestDb>>;
const DATE = "2027-02-02"; // Tuesday
const NOW = localToUtc("2027-02-01", 600);
const request = (over: Partial<OnlineBooking> = {}): OnlineBooking => ({
  id: crypto.randomUUID(), customerId: "c1", selection: [{ serviceId: "corte-mujer", extraIds: [] }], staffId: "profesional-1",
  start: localToUtc(DATE, 600), notes: "", manageTokenHash: null, ...over,
});
const book = (over: Partial<OnlineBooking> = {}) => bookOnline(t.db, request(over), NOW);

beforeAll(async () => {
  t = await createTestDb();
  await t.db.insert(customers).values({ id: "c1", name: "Prueba" });
});
afterAll(() => t.dispose());
beforeEach(async () => {
  await t.db.delete(appointments);
  await t.db.update(settings).set({ value: bookingSettings.parse({}) }).where(eq(settings.key, "booking"));
});

describe("online booking", () => {
  it("gives a contested slot to exactly one person", async () => {
    const results = await Promise.allSettled(Array.from({ length: 6 }, () => book()));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    for (const r of results) if (r.status === "rejected") expect(r.reason).toMatchObject({ code: "SLOT_TAKEN" });
    expect(await t.db.select().from(appointments)).toHaveLength(1);
    expect(await t.db.select().from(appointmentItems)).toHaveLength(1);
  });
  it("without preference, simultaneous bookings spread across the team", async () => {
    const results = await Promise.allSettled(Array.from({ length: 4 }, () => book({ staffId: null })));
    const staffIds = results.flatMap((r) => r.status === "fulfilled" ? [r.value.staffId] : []);
    expect(staffIds.sort()).toEqual(["profesional-1", "profesional-2"]);
  });
  it("combines tint and haircut and freezes price and duration", async () => {
    const { id } = await book({ selection: [
      { serviceId: "tinte-raiz", extraIds: [] }, { serviceId: "corte-mujer", extraIds: ["corte-mujer-pelo-largo"] },
    ] });
    const original = await t.db.query.services.findFirst({ where: eq(services.id, "tinte-raiz") });
    await t.db.update(services).set({ priceCents: 1 }).where(eq(services.id, "tinte-raiz"));
    const saved = await t.db.query.appointments.findFirst({ where: eq(appointments.id, id) });
    await t.db.update(services).set({ priceCents: original!.priceCents }).where(eq(services.id, "tinte-raiz"));
    expect(saved).toMatchObject({ priceCents: 6500, durationMin: 155, status: "confirmed" });
    expect(await t.db.select().from(busyRanges)).toHaveLength(2);
    // Another customer fits in the 35-minute wait.
    await book({ selection: [{ serviceId: "corte-hombre", extraIds: [] }], start: localToUtc(DATE, 630) });
  });
  it("rejects times that are not on offer", async () => {
    for (const start of [localToUtc(DATE, 607), localToUtc(DATE, 1200), localToUtc("2027-02-01", 660), localToUtc("2027-01-06", 600)]) {
      await expect(book({ start })).rejects.toMatchObject({ code: "SLOT_TAKEN" });
    }
  });
  it("rejects unknown, repeated or foreign selections", async () => {
    const corte = { serviceId: "corte-mujer", extraIds: [] };
    for (const selection of [[], [corte, corte], [{ serviceId: "x", extraIds: [] }], [{ ...corte, extraIds: ["keratina-pelo-largo"] }]]) {
      await expect(book({ selection })).rejects.toMatchObject({ code: "INVALID_SERVICES" });
    }
  });
  it("only offers stylists who do every service", async () => {
    await t.db.delete(staffServices).where(eq(staffServices.staffId, "profesional-1"));
    await expect(book()).rejects.toMatchObject({ code: "SLOT_TAKEN" });
    expect((await book({ staffId: null })).staffId).toBe("profesional-2");
    const all = await t.db.select().from(services);
    await t.db.insert(staffServices).values(all.map((s) => ({ staffId: "profesional-1", serviceId: s.id })));
  });
  it("stops while paused and stays pending with manual confirmation", async () => {
    const set = (value: object) => t.db.update(settings).set({ value: bookingSettings.parse(value) }).where(eq(settings.key, "booking"));
    await set({ paused: true });
    await expect(book()).rejects.toMatchObject({ code: "BOOKING_PAUSED" });
    await set({ autoConfirm: false });
    const { id } = await book();
    expect((await t.db.query.appointments.findFirst({ where: eq(appointments.id, id) }))?.status).toBe("pending");
  });
});

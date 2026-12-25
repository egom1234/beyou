import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { appointments, busyRanges, customers, scheduleExceptions, settings, staffAbsences } from "@/db/schema";
import { bookingSettings } from "@/lib/settings/schema";
import { createTestDb } from "./helpers";

let t: Awaited<ReturnType<typeof createTestDb>>;
const BASE = Date.UTC(2027, 1, 2, 9); // Tuesday 10:00 in Madrid
const at = (minutes: number) => new Date(BASE + minutes * 60_000);

type Options = { id?: string; staffId?: string; by?: "online" | "panel"; ranges: [number, number][] };
function book({ id = crypto.randomUUID(), staffId = "profesional-1", by = "online", ranges }: Options) {
  const first = ranges[0]!, last = ranges.at(-1)!;
  return t.db.batch([
    t.db.insert(appointments).values({
      id, customerId: "c1", staffId, startAt: at(first[0]), endAt: at(last[1]), status: "confirmed",
      scheduledBy: by, source: by, priceCents: 1000, durationMin: last[1] - first[0],
    }),
    t.db.insert(busyRanges).values(ranges.map(([s, e]) => ({ appointmentId: id, staffId, startAt: at(s), endAt: at(e) }))),
  ]);
}
async function rejection(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (error) {
    return `${error} ${(error as Error).cause}`;
  }
  return "accepted";
}

beforeAll(async () => { t = await createTestDb(); });
afterAll(() => t.dispose());
beforeEach(async () => {
  await t.db.delete(appointments);
  await t.db.delete(scheduleExceptions);
  await t.db.delete(staffAbsences);
  await t.db.insert(customers).values({ id: "c1", name: "Prueba" }).onConflictDoNothing();
  await t.db.update(settings).set({ value: bookingSettings.parse({}) }).where(eq(settings.key, "booking"));
});

describe("double booking", () => {
  it("lets exactly one of many simultaneous bookings win, leaving nothing behind", async () => {
    const results = await Promise.allSettled(Array.from({ length: 10 }, () => book({ ranges: [[0, 45]] })));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await t.db.select().from(appointments)).toHaveLength(1);
    expect(await t.db.select().from(busyRanges)).toHaveLength(1);
  });
  it.each([[[-10, 5]], [[10, 20]], [[40, 60]], [[-10, 60]]] as [number, number][][])("rejects overlap %j", async (range) => {
    await book({ ranges: [[0, 45]] });
    expect(await rejection(book({ ranges: [range] }))).toContain("SLOT_TAKEN");
  });
  it("accepts back-to-back bookings and other stylists", async () => {
    await book({ ranges: [[0, 45]] });
    await book({ ranges: [[45, 60]] });
    await book({ ranges: [[0, 45]], staffId: "profesional-2" });
  });
  it("allows a client inside a released wait, but not over active work", async () => {
    await book({ ranges: [[0, 30], [65, 95]] });
    await book({ ranges: [[30, 65]] });
    expect(await rejection(book({ ranges: [[90, 100]] }))).toContain("SLOT_TAKEN");
  });
  it("rejects moving a range onto another", async () => {
    await book({ ranges: [[0, 30]] });
    await book({ id: "second", ranges: [[30, 60]] });
    const move = t.db.update(busyRanges).set({ startAt: at(20) }).where(eq(busyRanges.appointmentId, "second"));
    expect(await rejection(move.run())).toContain("SLOT_TAKEN");
  });
  it("frees the time when cancelled", async () => {
    await book({ id: "first", ranges: [[0, 45]] });
    await t.db.update(appointments).set({ status: "cancelled" }).where(eq(appointments.id, "first"));
    await book({ ranges: [[0, 45]] });
  });
});

describe("closures", () => {
  const close = (staffId: string | null) =>
    t.db.insert(scheduleExceptions).values({ kind: "closed", staffId, startAt: at(0), endAt: at(60) });

  it("blocks online bookings but lets the panel override", async () => {
    await close(null);
    expect(await rejection(book({ ranges: [[30, 90]] }))).toContain("CLOSED");
    await book({ ranges: [[30, 90]], by: "panel" });
  });
  it("applies a stylist closure only to that stylist", async () => {
    await close("profesional-1");
    expect(await rejection(book({ ranges: [[0, 30]] }))).toContain("CLOSED");
    await book({ ranges: [[0, 30]], staffId: "profesional-2" });
  });
  it("blocks online bookings during an absence", async () => {
    await t.db.insert(staffAbsences).values({ staffId: "profesional-1", startAt: at(0), endAt: at(60) });
    expect(await rejection(book({ ranges: [[0, 30]] }))).toContain("CLOSED");
  });
  it("blocks moving a booking online into a closure", async () => {
    await book({ id: "moving", ranges: [[90, 120]] });
    await close(null);
    const move = t.db.update(appointments).set({ startAt: at(0), endAt: at(30) }).where(eq(appointments.id, "moving"));
    expect(await rejection(move.run())).toContain("CLOSED");
  });
  it("blocks online bookings while paused", async () => {
    await t.db.update(settings).set({ value: bookingSettings.parse({ paused: true }) }).where(eq(settings.key, "booking"));
    expect(await rejection(book({ ranges: [[0, 30]] }))).toContain("BOOKING_PAUSED");
    await book({ ranges: [[0, 30]], by: "panel" });
  });
});

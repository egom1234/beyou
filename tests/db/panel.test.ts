import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  appointments, auditLog, busyRanges, colorFormulas, consents, customers, scheduleExceptions, serviceCategories, services, staff, staffAbsences, users,
} from "@/db/schema";
import type { Actor } from "@/lib/auth/permissions";
import { verifyPassword } from "@/lib/auth/password";
import { addDays, localDate, localToUtc, weekdayOf } from "@/lib/booking/time";
import * as agenda from "@/lib/panel/agenda";
import * as closures from "@/lib/panel/closures";
import * as events from "@/lib/panel/events";
import * as people from "@/lib/panel/customers";
import { getReport } from "@/lib/panel/reports";
import * as catalogue from "@/lib/panel/services";
import * as config from "@/lib/panel/settings";
import * as team from "@/lib/panel/team";
import * as accounts from "@/lib/panel/users";
import { bookingSettings, businessSettings } from "@/lib/settings/schema";
import { createTestDb } from "./helpers";

let t: Awaited<ReturnType<typeof createTestDb>>;
const actor = (role: Actor["role"], staffId: string | null = null): Actor => ({ id: role, name: role, email: `${role}@example.com`, role, staffId });
const admin = actor("admin"), reception = actor("reception"), stylist = actor("stylist", "profesional-1");

// A future Tuesday, because closures only look at appointments still to come.
let DATE = addDays(localDate(Date.now()), 7);
while (weekdayOf(DATE) !== 2) DATE = addDays(DATE, 1);
const at = (hour: number, date = DATE) => localToUtc(date, hour * 60);
const cut = [{ serviceId: "corte-mujer", extraIds: [] }];
const contact = { name: "José Núñez", phone: "+34612345678", email: "jose@example.com", notes: "" };

const create = async (over: Partial<agenda.NewAppointment> = {}, by = admin) => {
  const result = await agenda.createAppointment(t.db, by, {
    customer: { id: "c1" }, selection: cut, staffId: "profesional-1", start: at(10), notes: "", override: false, notify: false, ...over,
  });
  if (!result.saved) throw new Error(result.reason);
  return result.id;
};
const find = async (id: string) => (await t.db.query.appointments.findFirst({ where: eq(appointments.id, id) }))!;

beforeAll(async () => {
  t = await createTestDb();
  await t.db.insert(users).values((["admin", "reception", "stylist"] as const).map((role) => ({ id: role, name: role, email: `${role}@example.com`, role, passwordHash: "x" })));
});
afterAll(() => t.dispose());
beforeEach(async () => {
  await t.db.delete(appointments);
  await t.db.delete(customers);
  await t.db.delete(scheduleExceptions);
  await t.db.delete(staffAbsences);
  await t.db.delete(auditLog);
  await t.db.insert(customers).values([{ id: "c1", ...contact }, { id: "c2", name: "Berta", phone: null, email: "b@example.com" }]);
});

describe("role permissions", () => {
  const FORBIDDEN = { name: "ForbiddenError" };
  const shift = { kind: "closed" as const, staffId: null, start: 1, end: 2, reason: "" };
  const customerOnly: [string, (a: Actor) => Promise<unknown>][] = [
    ["search customers", (a) => people.searchCustomers(t.db, a, "")],
    ["read a customer", (a) => people.getCustomer(t.db, a, "c1")],
    ["edit a customer", (a) => people.updateCustomer(t.db, a, "c1", contact)],
    ["merge", (a) => people.mergeCustomers(t.db, a, "c1", "c2")],
    ["erase", (a) => people.anonymizeCustomer(t.db, a, "c1")],
    ["export one", (a) => people.exportCustomer(t.db, a, "c1")],
    ["export all", (a) => people.customersCsv(t.db, a)],
    ["marketing", (a) => people.setMarketing(t.db, a, "c1", true)],
    ["add a formula", (a) => people.addFormula(t.db, a, "c1", "7.1")],
    ["create an appointment", (a) => create({}, a)],
    ["read event requests", (a) => events.listEvents(t.db, a)],
    ["answer an event request", (a) => events.setEventStatus(t.db, a, "x", "contacted")],
    ["read the waiting list", (a) => config.listWaitlist(t.db, a)],
  ];
  const adminOnly: [string, (a: Actor) => Promise<unknown>][] = [
    ["pause", (a) => closures.setPaused(t.db, a, false)],
    ["close", (a) => closures.closePeriod(t.db, a, shift, {})],
    ["absence", (a) => closures.closePeriod(t.db, a, { ...shift, kind: "absence", staffId: "profesional-1" }, {})],
    ["open", (a) => closures.openPeriod(t.db, a, shift)],
    ["remove a closure", (a) => closures.removeException(t.db, a, "x")],
    ["list services", (a) => catalogue.listServices(t.db, a)],
    ["save a category", (a) => catalogue.saveCategory(t.db, a, "categoria-1", "Corte y peinado")],
    ["reorder services", (a) => catalogue.moveService(t.db, a, "barba", 1)],
    ["read a stylist", (a) => team.getStaff(t.db, a, "profesional-1")],
    ["reports", (a) => getReport(t.db, a, DATE, DATE)],
    ["settings", (a) => config.saveSettings(t.db, a, "business", businessSettings.parse({}))],
    ["hours", async (a) => config.saveSalonHours(t.db, a, await config.getSalonHours(t.db))],
    ["holidays", (a) => config.deleteHoliday(t.db, a, "2000-01-01")],
    ["gallery", (a) => config.moveImage(t.db, a, "x", 1)],
    ["users", (a) => accounts.listUsers(t.db, a)],
  ];
  it.each(customerOnly)("admin and reception can, stylists cannot: %s", async (_name, run) => {
    await expect(run(stylist)).rejects.toMatchObject(FORBIDDEN);
    await run(reception);
  });
  it.each(adminOnly)("only admins can: %s", async (_name, run) => {
    await expect(run(stylist)).rejects.toMatchObject(FORBIDDEN);
    await expect(run(reception)).rejects.toMatchObject(FORBIDDEN);
    await run(admin);
  });
  it("keeps stylists inside their own agenda", async () => {
    const mine = await create();
    const other = await create({ staffId: "profesional-2" });
    expect((await agenda.listAppointments(t.db, stylist, {})).map((a) => a.id)).toEqual([mine]);
    expect(await agenda.listAppointments(t.db, stylist, { staffId: "profesional-2" })).toEqual([]);
    expect(await agenda.countAppointments(t.db, stylist, {})).toBe(1);
    expect(await agenda.listAppointments(t.db, actor("stylist"), {})).toEqual([]);
    await expect(agenda.getAppointment(t.db, stylist, other)).rejects.toMatchObject(FORBIDDEN);
    await expect(agenda.setStatus(t.db, stylist, other, "completed")).rejects.toMatchObject(FORBIDDEN);
    await expect(agenda.editAppointment(t.db, stylist, mine, { staffId: "profesional-2", override: true, notify: false })).rejects.toMatchObject(FORBIDDEN);
    await agenda.editAppointment(t.db, stylist, mine, { start: at(12), override: false, notify: false });
  });
});

describe("agenda", () => {
  it("creates an appointment with a new customer in one go", async () => {
    await create({ customer: { create: { ...contact, name: "Nueva" } } });
    await expect(create({ customer: { create: { ...contact, name: "Perdida" } } })).rejects.toThrow("ocupado");
    expect((await t.db.select().from(customers)).map((c) => c.name)).not.toContain("Perdida");
  });
  it("asks before booking outside hours, and never overlaps even when overridden", async () => {
    const late = { customer: { id: "c1" }, selection: cut, staffId: "profesional-1", start: at(20), notes: "", override: false, notify: false };
    expect(await agenda.createAppointment(t.db, admin, late)).toMatchObject({ saved: false });
    await create({ start: at(20), override: true });
    await expect(create({ start: at(20.5), override: true, notify: false })).rejects.toThrow("ocupado");
  });
  it("moves to another time and stylist, keeping price; a failed move changes nothing", async () => {
    const id = await create();
    await create({ start: at(12) });
    await t.db.update(services).set({ priceCents: 1 }).where(eq(services.id, "corte-mujer"));
    await agenda.editAppointment(t.db, reception, id, { start: at(11), staffId: "profesional-2", override: false, notify: false });
    await t.db.update(services).set({ priceCents: 2800 }).where(eq(services.id, "corte-mujer"));
    expect(await find(id)).toMatchObject({ startAt: new Date(at(11)), staffId: "profesional-2", priceCents: 2800 });
    await expect(agenda.editAppointment(t.db, admin, id, { start: at(12), staffId: "profesional-1", override: true, notify: false })).rejects.toThrow("ocupado");
    expect(await find(id)).toMatchObject({ startAt: new Date(at(11)), staffId: "profesional-2" });
    expect(await t.db.select().from(busyRanges).where(eq(busyRanges.appointmentId, id))).toHaveLength(1);
  });
  it("changes services and price", async () => {
    const id = await create();
    await agenda.editAppointment(t.db, admin, id, { selection: [{ serviceId: "tinte-raiz", extraIds: [] }, ...cut], override: false, notify: false });
    expect(await find(id)).toMatchObject({ durationMin: 140, priceCents: 6000 });
    await agenda.editAppointment(t.db, admin, id, { priceCents: 5500, override: false, notify: false });
    expect(await find(id)).toMatchObject({ durationMin: 140, priceCents: 5500, priceIsFrom: false });
  });
  it("follows the allowed status changes", async () => {
    const id = await create();
    await agenda.setStatus(t.db, admin, id, "in_progress");
    await agenda.setStatus(t.db, admin, id, "completed");
    await expect(agenda.setStatus(t.db, admin, id, "cancelled")).rejects.toThrow("no es posible");
    const other = await create({ start: at(12) });
    await agenda.setStatus(t.db, admin, other, "cancelled");
    expect(await t.db.select().from(busyRanges)).toHaveLength(1);
    await expect(agenda.editAppointment(t.db, admin, other, { start: at(13), override: true, notify: false })).rejects.toThrow("cancelada");
  });
  it("searches without accents and by phone", async () => {
    await create();
    for (const search of ["jose nunez", "NÚÑEZ", "612 345"]) expect(await agenda.listAppointments(t.db, admin, { search }), search).toHaveLength(1);
    expect(await agenda.listAppointments(t.db, admin, { search: "berta" })).toHaveLength(0);
  });
});

describe("closures", () => {
  const day = () => ({ kind: "closed" as const, staffId: null, start: at(0), end: at(24), reason: "" });
  it("saves nothing until every affected appointment has a decision", async () => {
    const [a, b] = [await create(), await create({ start: at(12) })];
    const first = await closures.closePeriod(t.db, admin, day(), { [a]: "cancel" });
    expect(first).toMatchObject({ saved: false, affected: [{ id: a }, { id: b }] });
    expect(await t.db.select().from(scheduleExceptions)).toHaveLength(0);
    expect((await find(a)).status).toBe("confirmed");

    expect(await closures.closePeriod(t.db, admin, day(), { [a]: "cancel", [b]: "keep" })).toEqual({ saved: true, affected: [] });
    expect([(await find(a)).status, (await find(b)).status]).toEqual(["cancelled", "confirmed"]);
  });
  it("looks only at that stylist for an absence", async () => {
    await create({ staffId: "profesional-2" });
    const absence = { ...day(), kind: "absence" as const, staffId: "profesional-1" };
    expect((await closures.closePeriod(t.db, admin, absence, {})).saved).toBe(true);
    expect(await agenda.createAppointment(t.db, admin, { customer: { id: "c1" }, selection: cut, staffId: "profesional-1", start: at(10), notes: "", override: false, notify: false }))
      .toMatchObject({ saved: false });
  });
  it("pausing keeps the other booking settings", async () => {
    await config.saveSettings(t.db, admin, "booking", bookingSettings.parse({ slotIntervalMin: 30 }));
    await closures.setPaused(t.db, admin, true);
    const row = await t.db.query.settings.findFirst({ where: (s, { eq: is }) => is(s.key, "booking") });
    expect(row?.value).toMatchObject({ paused: true, slotIntervalMin: 30 });
    await config.saveSettings(t.db, admin, "booking", bookingSettings.parse({}));
  });
});

describe("customers", () => {
  it("counts visits, spending and no-shows", async () => {
    await agenda.setStatus(t.db, admin, await create(), "completed");
    await agenda.setStatus(t.db, admin, await create({ start: at(12) }), "no_show");
    expect(await people.getCustomer(t.db, admin, "c1")).toMatchObject({ visits: 1, spentCents: 2800, noShows: 1, marketing: false });
  });
  it("merges a duplicate without losing anything", async () => {
    const id = await create({ customer: { id: "c2" } });
    await people.addFormula(t.db, admin, "c2", "7.1 + 20 vol");
    await people.mergeCustomers(t.db, admin, "c1", "c2");
    expect((await find(id)).customerId).toBe("c1");
    expect((await people.getCustomer(t.db, admin, "c1"))?.formulas).toHaveLength(1);
    expect(await people.getCustomer(t.db, admin, "c2")).toBeNull();
  });
  it("erases every personal detail, but not while there are upcoming appointments", async () => {
    const id = await create({ notes: "Vive en la calle Mayor" });
    await people.addFormula(t.db, admin, "c1", "formula-secreta");
    await people.setMarketing(t.db, admin, "c1", true);
    await people.updateCustomer(t.db, admin, "c1", { ...contact, notes: "secreto" });
    await expect(people.anonymizeCustomer(t.db, admin, "c1")).rejects.toThrow("citas pendientes");
    await agenda.setStatus(t.db, admin, id, "completed");
    await people.anonymizeCustomer(t.db, admin, "c1");
    const everything = JSON.stringify([
      await t.db.select().from(customers).where(eq(customers.id, "c1")), await find(id), await t.db.select().from(auditLog),
      await t.db.select().from(colorFormulas), await t.db.select().from(consents),
    ]);
    for (const secret of ["José", "612345678", "jose@", "Mayor", "secreto", "formula-secreta"]) expect(everything).not.toContain(secret);
    expect((await find(id)).priceCents).toBe(2800);
  });
  it("exports safe CSV", async () => {
    await people.updateCustomer(t.db, admin, "c2", { name: '=HYPERLINK("x")', phone: null, email: null, notes: "a;b\nc" });
    const csv = await people.customersCsv(t.db, admin);
    expect(csv).toContain(`"'=HYPERLINK(""x"")"`);
    expect(csv).toContain('"+34612345678"');
    expect(csv).toContain('"a;b\nc"');
  });
});

describe("configuration", () => {
  it("edits a service without touching booked appointments", async () => {
    const id = await create();
    const before = (await catalogue.getService(t.db, admin, "corte-mujer"))!;
    const input = catalogue.serviceSchema.parse({ ...before, extras: before.extras });
    await catalogue.saveService(t.db, admin, "corte-mujer", {
      ...input, priceCents: 9900, phases: [{ kind: "active", durationMin: 90 }], extras: [{ id: null, name: "Nuevo", priceCents: 100, extraMin: 5 }], staffIds: ["profesional-1"],
    });
    expect(await catalogue.getService(t.db, admin, "corte-mujer")).toMatchObject({ priceCents: 9900, staffIds: ["profesional-1"], extras: [{ name: "Nuevo" }] });
    await agenda.editAppointment(t.db, admin, id, { start: at(12), override: false, notify: false });
    expect(await find(id)).toMatchObject({ priceCents: 2800, durationMin: 45 });
    await catalogue.saveService(t.db, admin, "corte-mujer", input);
    expect((await catalogue.getService(t.db, admin, "corte-mujer"))?.priceCents).toBe(2800);
  });
  it("reorders services and protects categories in use", async () => {
    const names = async () => (await catalogue.listServices(t.db, admin))[0]!.services.map((s) => s.id);
    const before = await names();
    await catalogue.moveService(t.db, admin, before[1]!, -1);
    expect((await names()).slice(0, 2)).toEqual([before[1], before[0]]);
    await expect(catalogue.deleteCategory(t.db, admin, "categoria-1")).rejects.toThrow("Mueve antes");
    await catalogue.saveCategory(t.db, admin, null, "Vacía");
    const empty = (await t.db.select().from(serviceCategories)).find((c) => c.name === "Vacía")!;
    await catalogue.deleteCategory(t.db, admin, empty.id);
  });
  it("rejects overlapping shifts and will not deactivate somebody with appointments", async () => {
    const person = (await team.getStaff(t.db, admin, "profesional-1"))!;
    expect(team.weekSchema.safeParse([{ weekday: 1, startMin: 540, endMin: 700 }, { weekday: 1, startMin: 600, endMin: 800 }]).success).toBe(false);
    const input = team.staffSchema.parse(person);
    await create();
    await expect(team.saveStaff(t.db, admin, "profesional-1", { ...input, active: false })).rejects.toThrow("1 citas");
    await team.saveStaff(t.db, admin, "profesional-1", { ...input, name: "Marta" });
    expect(await team.getStaff(t.db, admin, "profesional-1")).toMatchObject({ name: "Marta", shifts: person.shifts.map(({ weekday, startMin }) => ({ weekday, startMin })) });
    await t.db.update(staff).set({ name: "Profesional 1" }).where(eq(staff.id, "profesional-1"));
  });
  it("manages users without letting admins lock themselves out", async () => {
    const eva = accounts.userSchema.parse({ name: "Eva", email: "Eva@Example.com", role: "stylist", staffId: "profesional-2", active: true });
    await accounts.saveUser(t.db, admin, null, eva, "una-clave-larga");
    await expect(accounts.saveUser(t.db, admin, null, eva, "una-clave-larga")).rejects.toThrow("Ya hay");
    const saved = (await t.db.query.users.findFirst({ where: eq(users.email, "eva@example.com") }))!;
    await accounts.saveUser(t.db, admin, saved.id, eva, "otra-clave-larga");
    const after = (await t.db.query.users.findFirst({ where: eq(users.id, saved.id) }))!;
    expect(after.sessionVersion).toBe(2);
    expect(await verifyPassword("otra-clave-larga", after.passwordHash)).toBe(true);
    await expect(accounts.saveUser(t.db, admin, "admin", { ...eva, role: "reception" }, null)).rejects.toThrow("administrador");
    expect(accounts.userSchema.safeParse({ ...eva, staffId: "" }).success).toBe(false);
    expect(config.imageType(new TextEncoder().encode("<svg onload=x>"))).toBeNull();
  });
});

describe("reports", () => {
  it("adds up income, occupancy and rates for the period", async () => {
    await agenda.setStatus(t.db, admin, await create(), "completed");
    await agenda.setStatus(t.db, admin, await create({ start: at(12) }), "no_show");
    await agenda.setStatus(t.db, admin, await create({ start: at(15) }), "cancelled");
    await create({ start: at(16), staffId: "profesional-2" });
    const report = await getReport(t.db, admin, DATE, DATE);
    expect(report).toMatchObject({ total: 4, completed: 1, incomeCents: 2800, expectedCents: 2800, cancelled: 1, noShows: 1 });
    expect(report.topServices).toEqual([{ name: "Corte mujer", n: 2 }]);
    // 9:30-19:00 minus a one-hour break; two 50-minute blocks (cleanup included).
    expect(report.occupancy.find((o) => o.staffId === "profesional-1")).toMatchObject({ availableMin: 510, busyMin: 100 });
    expect((await getReport(t.db, admin, addDays(DATE, 1), addDays(DATE, 1))).total).toBe(0);
  });
});

describe("staff photo", () => {
  it("replaces and removes the stored file, and only for administrators", async () => {
    const files = new Map<string, unknown>();
    const bucket = { put: async (key: string, value: unknown) => { files.set(key, value); }, delete: async (key: string) => { files.delete(key); } } as unknown as R2Bucket;
    const photo = { bytes: new Uint8Array([0xff, 0xd8, 0xff, 0]), width: 10, height: 10 };
    const set = (by: Actor, input: typeof photo | null) => config.setStaffPhoto(t.db, bucket, by, "profesional-1", input);
    await expect(set(reception, photo)).rejects.toThrow("No tienes permiso");
    await expect(set(admin, { ...photo, bytes: new Uint8Array(4) })).rejects.toThrow("no es válida");
    await set(admin, photo);
    await set(admin, photo);
    const person = await t.db.query.staff.findFirst({ where: eq(staff.id, "profesional-1") });
    expect([...files.keys()]).toEqual([person!.imageId]);
    expect(await config.listImages(t.db)).toEqual([]);
    await set(admin, null);
    expect(files.size).toBe(0);
  });
});

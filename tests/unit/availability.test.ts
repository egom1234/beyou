import { describe, expect, it } from "vitest";
import { type AvailabilityInput, findSlots, rankByLoad, type StaffSchedule } from "@/lib/booking/availability";
import { buildPlan, type PlanItem } from "@/lib/booking/plan";
import { customerCanChange } from "@/lib/booking/policy";
import { localToUtc } from "@/lib/booking/time";

const TUESDAY = "2027-02-02";
const NOW = localToUtc("2027-02-01", 600);
const rules = { paused: false, slotIntervalMin: 15, minNoticeMin: 0, maxAdvanceDays: 365 };
const h = (hours: number, minutes = 0) => hours * 60 + minutes;
const range = (date: string, from: number, to: number) => ({ start: localToUtc(date, from), end: localToUtc(date, to) });

const item = (over: Partial<PlanItem> = {}): PlanItem => ({
  serviceId: "s", name: "S", priceCents: 1000, priceType: "fixed", cleanupMin: 0, releaseDuringWait: false,
  phases: [{ kind: "active", durationMin: 60 }], extras: [], ...over,
});
const tint = (over: Partial<PlanItem> = {}) => item({
  releaseDuringWait: true, phases: [{ kind: "active", durationMin: 30 }, { kind: "wait", durationMin: 35 }, { kind: "active", durationMin: 30 }], ...over,
});
const everyDay = (startMin: number, endMin: number) => [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({ weekday, startMin, endMin }));
const stylist = (over: Partial<StaffSchedule> = {}): StaffSchedule =>
  ({ id: "a", shifts: everyDay(h(9), h(12)), breaks: [], absences: [], busy: [], ...over });
const salon = (over: Partial<AvailabilityInput> = {}): AvailabilityInput =>
  ({ salonHours: everyDay(h(9), h(12)), closedHolidays: new Set(), exceptions: [], staff: [stylist()], ...over });

const clock = new Intl.DateTimeFormat("es-ES", { timeZone: "Europe/Madrid", hour: "2-digit", minute: "2-digit" });
function times(input: AvailabilityInput, items = [item()], date = TUESDAY, over = {}, now = NOW) {
  return findSlots(input, buildPlan(items), { ...rules, slotIntervalMin: 30, ...over }, date, now).map((s) => clock.format(s.start));
}

describe("plan", () => {
  it("splits a tint into phases and frees the wait only when allowed", () => {
    expect(buildPlan([tint()])).toMatchObject({ durationMin: 95, busy: [{ start: 0, end: 30 }, { start: 65, end: 95 }] });
    expect(buildPlan([tint({ releaseDuringWait: false })]).busy).toEqual([{ start: 0, end: 95 }]);
  });
  it("chains services, adds extras to the first active phase and cleans up once", () => {
    const plan = buildPlan([
      tint({ cleanupMin: 5, extras: [{ name: "Pelo largo", priceCents: 500, extraMin: 15 }] }),
      item({ cleanupMin: 10, priceType: "from", priceCents: 2000 }),
    ]);
    expect(plan).toMatchObject({ durationMin: 170, priceCents: 3500, priceIsFrom: true });
    expect(plan.busy).toEqual([{ start: 0, end: 45 }, { start: 80, end: 180 }]);
  });
});

describe("slots", () => {
  it("fills the opening hours, and cleanup must fit before closing", () => {
    expect(times(salon())).toEqual(["09:00", "09:30", "10:00", "10:30", "11:00"]);
    expect(times(salon(), [item({ cleanupMin: 5 })])).toEqual(["09:00", "09:30", "10:00", "10:30"]);
  });
  it("respects breaks and existing appointments", () => {
    const breaks = [{ weekday: 2, startMin: h(10), endMin: h(10, 30) }];
    expect(times(salon({ staff: [stylist({ breaks })] }))).toEqual(["09:00", "10:30", "11:00"]);
    expect(times(salon({ staff: [stylist({ busy: [range(TUESDAY, h(10), h(11))] })] }))).toEqual(["09:00", "11:00"]);
  });
  it("offers a tint around a haircut or break that fits in its wait", () => {
    const busy = [range(TUESDAY, h(9, 30), h(10))];
    expect(times(salon({ staff: [stylist({ busy })] }), [tint()])).toContain("09:00");
    expect(times(salon({ staff: [stylist({ busy })] }), [tint({ releaseDuringWait: false })])).not.toContain("09:00");
    const breaks = [{ weekday: 2, startMin: h(9, 30), endMin: h(10) }];
    expect(times(salon({ staff: [stylist({ breaks })] }), [tint()])).toContain("09:00");
  });
  it("offers a short service inside somebody else's tint wait", () => {
    const busy = [range(TUESDAY, h(9), h(9, 30)), range(TUESDAY, h(10, 5), h(12))];
    expect(times(salon({ staff: [stylist({ busy })] }), [item({ phases: [{ kind: "active", durationMin: 30 }] })])).toEqual(["09:30"]);
  });
  it("applies minimum notice, maximum advance and pause", () => {
    const now = localToUtc(TUESDAY, h(9));
    expect(times(salon(), [item()], TUESDAY, { minNoticeMin: 120 }, now)).toEqual(["11:00"]);
    expect(times(salon(), [item()], "2027-02-03", { maxAdvanceDays: 1 })).toEqual([]);
    expect(times(salon(), [item()], TUESDAY, { maxAdvanceDays: 1 })).not.toEqual([]);
    expect(times(salon(), [item()], TUESDAY, { paused: true })).toEqual([]);
  });
  it("lists every free stylist and ranks them by load", () => {
    const input = salon({ staff: [stylist({ busy: [range(TUESDAY, h(9), h(10))] }), stylist({ id: "b" })] });
    const slots = findSlots(input, buildPlan([item()]), rules, TUESDAY, NOW);
    expect(slots[0]?.staffIds).toEqual(["b"]);
    expect(slots.at(-1)?.staffIds).toEqual(["a", "b"]);
    expect(rankByLoad(input, ["a", "b"], TUESDAY)).toEqual(["b", "a"]);
  });
});

describe("closures and exceptional openings", () => {
  const closed = (from: number, to: number, staffId: string | null = null) => ({ kind: "closed" as const, staffId, ...range(TUESDAY, from, to) });
  const open = (from: number, to: number, staffId: string | null = null) => ({ kind: "open" as const, staffId, ...range(TUESDAY, from, to) });

  it("closes a day, a time range or one stylist", () => {
    expect(times(salon({ exceptions: [closed(0, 1440)] }))).toEqual([]);
    expect(times(salon({ exceptions: [closed(h(9), h(10, 10))] }))).toEqual(["10:30", "11:00"]);
    expect(times(salon({ exceptions: [closed(0, 1440, "b")] }))).toHaveLength(5);
  });
  it("does not let a customer wait through a closure or an absence", () => {
    const gap = range(TUESDAY, h(9, 35), h(10));
    expect(times(salon({ exceptions: [{ kind: "closed", staffId: null, ...gap }] }), [tint()])).not.toContain("09:00");
    expect(times(salon({ staff: [stylist({ absences: [gap] })] }), [tint()])).not.toContain("09:00");
  });
  it("closes holidays unless there is an exceptional opening", () => {
    const closedHolidays = new Set([TUESDAY]);
    expect(times(salon({ closedHolidays }))).toEqual([]);
    expect(times(salon({ closedHolidays, exceptions: [open(h(10), h(11))] }))).toEqual(["10:00"]);
  });
  it("opens a closed weekday for everyone or one stylist, and closures win", () => {
    const shut = { salonHours: [], staff: [stylist({ shifts: [] }), stylist({ id: "b", shifts: [] })] };
    const slots = (exceptions: AvailabilityInput["exceptions"]) =>
      findSlots(salon({ ...shut, exceptions }), buildPlan([item()]), rules, TUESDAY, NOW);
    expect(slots([open(h(16), h(17))])[0]?.staffIds).toEqual(["a", "b"]);
    expect(slots([open(h(16), h(17), "b")])[0]?.staffIds).toEqual(["b"]);
    expect(slots([open(h(16), h(17)), closed(h(16, 30), h(18))])).toEqual([]);
  });
});

describe("daylight saving time", () => {
  it.each([
    ["2027-03-27", "08:00"], ["2027-03-28", "07:00"], // clocks go forward
    ["2027-10-30", "07:00"], ["2027-10-31", "08:00"], // clocks go back
  ])("opens at 9:00 in Madrid on %s", (date, utc) => {
    expect(times(salon(), [item()], date)).toEqual(["09:00", "09:30", "10:00", "10:30", "11:00"]);
    expect(new Date(localToUtc(date, h(9))).toISOString()).toBe(`${date}T${utc}:00.000Z`);
  });
  it("counts real minutes across the change itself", () => {
    const night = { salonHours: everyDay(h(1), h(4)), staff: [stylist({ shifts: everyDay(h(1), h(4)) })] };
    expect(times(salon(night), [item()], "2027-03-28")).toEqual(["01:00", "01:30", "03:00"]);
    expect(times(salon(night), [item()], "2027-10-31")).toHaveLength(7);
  });
});

describe("customer changes", () => {
  const start = localToUtc(TUESDAY, h(10));
  const appointment = { status: "confirmed" as const, startAt: new Date(start) };
  it("allows them up to the deadline and never afterwards", () => {
    expect(customerCanChange(appointment, 1440, start - 1440 * 60_000)).toBe(true);
    expect(customerCanChange(appointment, 1440, start - 1440 * 60_000 + 1)).toBe(false);
    expect(customerCanChange(appointment, 0, start + 1)).toBe(false);
    expect(customerCanChange({ ...appointment, status: "cancelled" }, 0, start - 1440 * 60_000)).toBe(false);
  });
});

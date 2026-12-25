import { type BookingPlan, busyAt, spanAt } from "./plan";
import { fitsInside, overlaps, type Range, subtract, union } from "./ranges";
import { addDays, localDate, localToUtc, MINUTE, weekdayOf } from "./time";

export type WeeklyRange = { weekday: number; startMin: number; endMin: number };
export type StaffSchedule = {
  id: string; // listed in the salon's order
  shifts: WeeklyRange[];
  breaks: WeeklyRange[];
  absences: Range[];
  busy: Range[];
};
export type ScheduleException = Range & { kind: "closed" | "open"; staffId: string | null };

export type AvailabilityInput = {
  salonHours: WeeklyRange[];
  closedHolidays: ReadonlySet<string>;
  exceptions: ScheduleException[];
  staff: StaffSchedule[];
};
export type BookingRules = { paused: boolean; slotIntervalMin: number; minNoticeMin: number; maxAdvanceDays: number };
export type Slot = { start: number; staffIds: string[] };

function onDate(date: string, weekly: WeeklyRange[]): Range[] {
  const weekday = weekdayOf(date);
  return weekly.filter((r) => r.weekday === weekday)
    .map((r) => ({ start: localToUtc(date, r.startMin), end: localToUtc(date, r.endMin) }));
}

/**
 * Opening and working time of one stylist on one date.
 * - A closed holiday cancels the normal hours and shifts.
 * - An exceptional opening adds time for one stylist, or for all when it has none.
 * - Closures and absences always win.
 */
function dayWindows(input: AvailabilityInput, staff: StaffSchedule, date: string) {
  const day = { start: localToUtc(date, 0), end: localToUtc(date, 1440) };
  const mine = input.exceptions.filter((e) => (e.staffId === null || e.staffId === staff.id) && overlaps(e, day));
  const opened = mine.filter((e) => e.kind === "open")
    .map((e) => ({ start: Math.max(e.start, day.start), end: Math.min(e.end, day.end) }));
  const blocked = [...mine.filter((e) => e.kind === "closed"), ...staff.absences];
  const holiday = input.closedHolidays.has(date);

  const open = union([...(holiday ? [] : onDate(date, input.salonHours)), ...opened]);
  const shifts = union([...(holiday ? [] : onDate(date, staff.shifts)), ...opened]);
  return {
    open, // unclipped, so closures do not shift the slot grid
    /** The customer needs the salon open and the stylist present throughout. */
    presence: subtract(open, blocked),
    /** Breaks only clash with active work: a stylist may rest while a tint sets. */
    working: subtract(shifts, [...blocked, ...onDate(date, staff.breaks), ...staff.busy]),
  };
}

/** Free starting times on a Madrid date, with every stylist able to take each one. */
export function findSlots(input: AvailabilityInput, plan: BookingPlan, rules: BookingRules, date: string, now: number): Slot[] {
  if (rules.paused || date > addDays(localDate(now), rules.maxAdvanceDays)) return [];
  const earliest = now + rules.minNoticeMin * MINUTE;
  const byStart = new Map<number, string[]>();

  for (const staff of input.staff) {
    const { open, presence, working } = dayWindows(input, staff, date);
    for (const window of open) {
      // The grid starts at opening time and advances in real minutes, so DST is safe.
      for (let start = window.start; start < window.end; start += rules.slotIntervalMin * MINUTE) {
        if (start < earliest) continue;
        if (!fitsInside(spanAt(plan, start), presence)) continue;
        if (!busyAt(plan, start).every((range) => fitsInside(range, working))) continue;
        byStart.set(start, [...(byStart.get(start) ?? []), staff.id]);
      }
    }
  }
  return [...byStart].map(([start, staffIds]) => ({ start, staffIds })).sort((a, b) => a.start - b.start);
}

/** For "no preference": least booked that day first; ties keep the salon's order. */
export function rankByLoad(input: AvailabilityInput, staffIds: string[], date: string): string[] {
  const day = { start: localToUtc(date, 0), end: localToUtc(date, 1440) };
  const load = (id: string) => (input.staff.find((s) => s.id === id)?.busy ?? [])
    .filter((b) => overlaps(b, day)).reduce((sum, b) => sum + b.end - b.start, 0);
  return [...staffIds].sort((a, b) => load(a) - load(b));
}

/** Whether a booking respects hours, breaks, closures and absences, ignoring other bookings. */
export function fitsSchedule(input: AvailabilityInput, plan: BookingPlan, staffId: string, start: number): boolean {
  const staff = input.staff.find((s) => s.id === staffId);
  if (!staff) return false;
  const { presence, working } = dayWindows(input, { ...staff, busy: [] }, localDate(start));
  return fitsInside(spanAt(plan, start), presence) && busyAt(plan, start).every((range) => fitsInside(range, working));
}

/** When a stylist can work on a date, before any booking. */
export function workingRanges(input: AvailabilityInput, staff: StaffSchedule, date: string): Range[] {
  const { open, working } = dayWindows(input, { ...staff, busy: [] }, date);
  return working.flatMap((w) => open.map((o) => ({ start: Math.max(w.start, o.start), end: Math.min(w.end, o.end) })))
    .filter((r) => r.start < r.end).sort((a, b) => a.start - b.start);
}
export function workingMinutes(input: AvailabilityInput, staff: StaffSchedule, date: string): number {
  return workingRanges(input, staff, date).reduce((sum, r) => sum + r.end - r.start, 0) / MINUTE;
}

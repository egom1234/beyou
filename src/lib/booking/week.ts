import "server-only";
import type { Db } from "@/db/client";
import { type BookingRules, findSlots } from "./availability";
import { loadAvailability } from "./load";
import type { BookingPlan } from "./plan";
import { addDays, localDate } from "./time";

export type Week = {
  from: string;
  days: { date: string; starts: number[] }[];
  hasPrevious: boolean;
  hasNext: boolean;
};
export type WeekQuery = {
  /** First date to show. Null jumps to the first date with free time. */
  from: string | null;
  staffId: string | null;
  ignoreAppointmentId?: string;
};

export async function findWeek(db: Db, plan: BookingPlan, rules: BookingRules, query: WeekQuery, now = Date.now()): Promise<Week> {
  const today = localDate(now);
  const last = addDays(today, rules.maxAdvanceDays);
  const min = (a: string, b: string) => (a < b ? a : b);
  let from = query.from === null || query.from < today ? today : min(query.from, last);
  const until = query.from === null ? last : min(addDays(from, 6), last);

  const input = await loadAvailability(db, plan.items.map((i) => i.serviceId).filter(Boolean), from, until, query.ignoreAppointmentId);
  if (query.staffId !== null) input.staff = input.staff.filter((s) => s.id === query.staffId);
  const startsOn = (date: string) => (date > last ? [] : findSlots(input, plan, rules, date, now).map((s) => s.start));

  if (query.from === null) {
    let date = from;
    while (date <= last && startsOn(date).length === 0) date = addDays(date, 1);
    if (date <= last) from = date;
  }
  return {
    from,
    days: Array.from({ length: 7 }, (_, i) => addDays(from, i)).map((date) => ({ date, starts: startsOn(date) })),
    hasPrevious: from > today,
    hasNext: addDays(from, 7) <= last,
  };
}

import { DateTime } from "luxon";

export const ZONE = "Europe/Madrid";
export const MINUTE = 60_000;

/** Wall-clock minutes on a Madrid date to a UTC instant. 1440 is the next midnight. */
export function localToUtc(date: string, minutes: number): number {
  const day = DateTime.fromISO(date, { zone: ZONE });
  if (!day.isValid) throw new RangeError(`Invalid date: ${date}`);
  if (minutes === 1440) return day.plus({ days: 1 }).toMillis();
  // Setting the clock (not adding minutes) keeps 10:00 at 10:00 on DST days.
  return day.set({ hour: Math.floor(minutes / 60), minute: minutes % 60 }).toMillis();
}

export function localDate(instant: number): string {
  return DateTime.fromMillis(instant, { zone: ZONE }).toISODate()!;
}

export function weekdayOf(date: string): number {
  return DateTime.fromISO(date, { zone: ZONE }).weekday;
}

export function addDays(date: string, days: number): string {
  return DateTime.fromISO(date, { zone: ZONE }).plus({ days }).toISODate()!;
}

/** Wall-clock minutes from midnight in Madrid. */
export function localMinutes(instant: number): number {
  const time = DateTime.fromMillis(instant, { zone: ZONE });
  return time.hour * 60 + time.minute;
}

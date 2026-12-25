import type { ScheduleException, WeeklyRange } from "./booking/availability";
import { formatDay, formatTime } from "./booking/format";
import { type Range, subtract, union } from "./booking/ranges";
import { addDays, localDate, localToUtc, weekdayOf } from "./booking/time";

export const WEEKDAYS = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"];
const clock = (minutes: number) => `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")}`;

/** "Martes a viernes: 9:30 a 19:00". Joins consecutive days with the same hours. */
export function groupHours(hours: WeeklyRange[]): { days: string; times: string }[] {
  const groups: { first: number; last: number; times: string }[] = [];
  for (let day = 0; day < 7; day++) {
    const times = hours.filter((h) => h.weekday === day + 1).sort((a, b) => a.startMin - b.startMin)
      .map((h) => `${clock(h.startMin)} a ${clock(h.endMin)}`).join(" y ") || "Cerrado";
    const previous = groups.at(-1);
    if (previous?.times === times) previous.last = day;
    else groups.push({ first: day, last: day, times });
  }
  return groups.map(({ first, last, times }) => ({
    days: first === last ? WEEKDAYS[first]! : `${WEEKDAYS[first]} ${last === first + 1 ? "y" : "a"} ${WEEKDAYS[last]!.toLowerCase()}`, times,
  }));
}

export type Schedule = { hours: WeeklyRange[]; holidays: { date: string; name: string }[]; exceptions: ScheduleException[] };

/** When the salon is open on one day. A closure wins over an exceptional opening. */
export function openOn({ hours, holidays, exceptions }: Schedule, date: string): Range[] {
  const day = { start: localToUtc(date, 0), end: localToUtc(addDays(date, 1), 0) };
  const usual = holidays.some((h) => h.date === date) ? [] : hours.filter((h) => h.weekday === weekdayOf(date))
    .map((h) => ({ start: localToUtc(date, h.startMin), end: localToUtc(date, h.endMin) }));
  const extra = exceptions.filter((e) => e.kind === "open").map((e) => ({ start: Math.max(e.start, day.start), end: Math.min(e.end, day.end) })).filter((r) => r.start < r.end);
  return subtract(union([...usual, ...extra]), exceptions.filter((e) => e.kind === "closed" && e.staffId === null));
}
export const describeRanges = (ranges: Range[]) => ranges.map((r) => `${formatTime(r.start)} a ${formatTime(r.end)}`).join(" y ") || "Cerrado";

/** Days in the coming weeks that differ from the usual hours. */
export function unusualDays(schedule: Schedule, from: string, days: number): { date: string; day: string; times: string; reason: string }[] {
  const plain = { ...schedule, holidays: [], exceptions: [] };
  return Array.from({ length: days }, (_, i) => addDays(from, i)).flatMap((date) => {
    const times = describeRanges(openOn(schedule, date));
    if (times === describeRanges(openOn(plain, date))) return [];
    return [{ date, day: formatDay(date), times, reason: schedule.holidays.find((h) => h.date === date)?.name ?? "" }];
  });
}
export const today = () => localDate(Date.now());

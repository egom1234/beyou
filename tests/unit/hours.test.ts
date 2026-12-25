import { describe, expect, it } from "vitest";
import { localToUtc } from "@/lib/booking/time";
import { describeRanges, groupHours, openOn, type Schedule, unusualDays } from "@/lib/hours";

const hours = [2, 3, 4, 5].flatMap((weekday) => [{ weekday, startMin: 1020, endMin: 1140 }, { weekday, startMin: 570, endMin: 840 }]).concat({ weekday: 6, startMin: 540, endMin: 840 });
const schedule = (over: Partial<Schedule> = {}): Schedule => ({ hours, holidays: [], exceptions: [], ...over });
const at = (date: string, hour: number) => localToUtc(date, hour * 60);
const TUESDAY = "2027-02-02", SUNDAY = "2027-02-07";
const text = (s: Schedule, date: string) => describeRanges(openOn(s, date));

describe("opening hours", () => {
  it("groups equal days", () => {
    expect(groupHours(hours)).toEqual([
      { days: "Lunes", times: "Cerrado" }, { days: "Martes a viernes", times: "9:30 a 14:00 y 17:00 a 19:00" },
      { days: "Sábado", times: "9:00 a 14:00" }, { days: "Domingo", times: "Cerrado" },
    ]);
    expect(groupHours([])).toEqual([{ days: "Lunes a domingo", times: "Cerrado" }]);
  });
  it("applies holidays, openings and closures", () => {
    expect(text(schedule(), TUESDAY)).toBe("09:30 a 14:00 y 17:00 a 19:00");
    const holidays = [{ date: TUESDAY, name: "Fiesta" }];
    expect(text(schedule({ holidays }), TUESDAY)).toBe("Cerrado");
    const open = { kind: "open" as const, staffId: "a", start: at(TUESDAY, 10), end: at(TUESDAY, 13) };
    expect(text(schedule({ holidays, exceptions: [open] }), TUESDAY)).toBe("10:00 a 13:00");
    const closed = { kind: "closed" as const, staffId: null, start: at(TUESDAY, 12), end: at(TUESDAY, 24) };
    expect(text(schedule({ holidays, exceptions: [open, closed] }), TUESDAY)).toBe("10:00 a 12:00");
  });
  it("ignores one person's closure", () => {
    const own = { kind: "closed" as const, staffId: "a", start: at(TUESDAY, 0), end: at(TUESDAY, 24) };
    expect(text(schedule({ exceptions: [own] }), TUESDAY)).toBe("09:30 a 14:00 y 17:00 a 19:00");
  });
  it("lists only days that really change", () => {
    const holidays = [{ date: TUESDAY, name: "Fiesta" }, { date: SUNDAY, name: "Domingo" }];
    expect(unusualDays(schedule({ holidays }), "2027-02-01", 30)).toEqual([{ date: TUESDAY, day: "martes, 2 de febrero", times: "Cerrado", reason: "Fiesta" }]);
  });
  it("copes with the clock change", () => {
    expect(text(schedule({ hours: [{ weekday: 7, startMin: 60, endMin: 600 }] }), "2027-03-28")).toBe("01:00 a 10:00");
  });
});

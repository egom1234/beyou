import "server-only";
import { and, count, desc, eq, gte, lt, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { appointmentItems, appointments, busyRanges, staff } from "@/db/schema";
import { type Actor, assertCan } from "@/lib/auth/permissions";
import { workingMinutes } from "@/lib/booking/availability";
import { loadAvailability } from "@/lib/booking/load";
import { addDays, localToUtc } from "@/lib/booking/time";
import { PanelError } from "./core";

export async function getReport(db: Db, actor: Actor, fromDate: string, toDate: string) {
  assertCan(actor, "reports:view");
  if (fromDate > toDate || toDate > addDays(fromDate, 366)) throw new PanelError("Elige un periodo de un año como máximo.");
  const from = new Date(localToUtc(fromDate, 0));
  const to = new Date(localToUtc(toDate, 1440));
  const inPeriod = and(gte(appointments.startAt, from), lt(appointments.startAt, to));
  const [byStatus, byStaff, topServices, busy] = await db.batch([
    db.select({ status: appointments.status, n: count(), cents: sql<number>`sum(${appointments.priceCents})` })
      .from(appointments).where(inPeriod).groupBy(appointments.status),
    db.select({ staffId: staff.id, name: staff.name, n: count(), cents: sql<number>`sum(${appointments.priceCents})` })
      .from(appointments).innerJoin(staff, eq(staff.id, appointments.staffId))
      .where(and(inPeriod, eq(appointments.status, "completed"))).groupBy(staff.id).orderBy(desc(sql`4`)),
    db.select({ name: appointmentItems.name, n: count() }).from(appointmentItems)
      .innerJoin(appointments, eq(appointments.id, appointmentItems.appointmentId))
      .where(and(inPeriod, sql`${appointments.status} NOT IN ('cancelled', 'no_show')`))
      .groupBy(appointmentItems.name).orderBy(desc(count()), appointmentItems.name).limit(10),
    db.select({ staffId: busyRanges.staffId, ms: sql<number>`sum(${busyRanges.endAt} - ${busyRanges.startAt})` })
      .from(busyRanges).where(and(gte(busyRanges.startAt, from), lt(busyRanges.startAt, to))).groupBy(busyRanges.staffId),
  ]);

  const input = await loadAvailability(db, null, fromDate, toDate);
  const occupancy = input.staff.map((person) => {
    let available = 0;
    for (let date = fromDate; date <= toDate; date = addDays(date, 1)) available += workingMinutes(input, person, date);
    return { staffId: person.id, availableMin: available, busyMin: (busy.find((b) => b.staffId === person.id)?.ms ?? 0) / 60_000 };
  });
  const status = (key: string) => byStatus.find((s) => s.status === key);
  const total = byStatus.reduce((sum, s) => sum + s.n, 0);
  return {
    total, incomeCents: status("completed")?.cents ?? 0, completed: status("completed")?.n ?? 0,
    expectedCents: (status("pending")?.cents ?? 0) + (status("confirmed")?.cents ?? 0) + (status("in_progress")?.cents ?? 0),
    cancelled: status("cancelled")?.n ?? 0, noShows: status("no_show")?.n ?? 0,
    byStaff, topServices, occupancy,
  };
}

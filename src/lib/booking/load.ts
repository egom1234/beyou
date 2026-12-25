import "server-only";
import { and, asc, eq, gt, gte, inArray, lt, lte, ne } from "drizzle-orm";
import type { Db } from "@/db/client";
import {
  busyRanges, holidays, salonHours, scheduleExceptions, serviceExtras, servicePhases, services,
  staff, staffAbsences, staffBreaks, staffServices, staffShifts,
} from "@/db/schema";
import type { AvailabilityInput } from "./availability";
import { BookingError } from "./errors";
import { type BookingPlan, buildPlan } from "./plan";
import { localToUtc } from "./time";

export type ServiceSelection = { serviceId: string; extraIds: string[] };
export const MAX_SERVICES = 5;

/** Prices and durations always come from the database, never from the browser. */
export async function loadPlan(db: Db, selection: ServiceSelection[]): Promise<BookingPlan> {
  const ids = selection.map((s) => s.serviceId);
  if (ids.length === 0 || ids.length > MAX_SERVICES || new Set(ids).size !== ids.length) throw new BookingError("INVALID_SERVICES");
  const [serviceRows, phaseRows, extraRows] = await db.batch([
    db.select().from(services).where(and(inArray(services.id, ids), eq(services.active, true))),
    db.select().from(servicePhases).where(inArray(servicePhases.serviceId, ids)).orderBy(asc(servicePhases.position)),
    db.select().from(serviceExtras).where(and(inArray(serviceExtras.serviceId, ids), eq(serviceExtras.active, true))),
  ]);
  return buildPlan(selection.map(({ serviceId, extraIds }) => {
    const service = serviceRows.find((s) => s.id === serviceId);
    const phases = phaseRows.filter((p) => p.serviceId === serviceId);
    const extras = extraRows.filter((e) => e.serviceId === serviceId && extraIds.includes(e.id));
    if (!service || phases.length === 0 || extras.length !== extraIds.length) throw new BookingError("INVALID_SERVICES");
    return {
      serviceId, name: service.name, priceCents: service.priceCents, priceType: service.priceType,
      cleanupMin: service.cleanupMin, releaseDuringWait: service.releaseDuringWait,
      phases: phases.map(({ kind, durationMin }) => ({ kind, durationMin })),
      extras: extras.map(({ name, priceCents, extraMin }) => ({ name, priceCents, extraMin })),
    };
  }));
}

/**
 * Everything needed for the dates given, for stylists who do all the services online.
 * With serviceIds null (the panel) it includes every active stylist.
 */
export async function loadAvailability(
  db: Db, serviceIds: string[] | null, fromDate: string, toDate: string, ignoreAppointmentId = "",
): Promise<AvailabilityInput> {
  const from = new Date(localToUtc(fromDate, 0));
  const to = new Date(localToUtc(toDate, 1440));
  const [hours, holidayRows, exceptions, staffRows, skills, shifts, breaks, absences, busy] = await db.batch([
    db.select().from(salonHours),
    db.select().from(holidays).where(and(gte(holidays.date, fromDate), lte(holidays.date, toDate), eq(holidays.closed, true))),
    db.select().from(scheduleExceptions).where(and(lt(scheduleExceptions.startAt, to), gt(scheduleExceptions.endAt, from))),
    db.select().from(staff).where(and(eq(staff.active, true), serviceIds ? eq(staff.onlineBookable, true) : undefined)).orderBy(asc(staff.sortOrder), asc(staff.id)),
    db.select().from(staffServices).where(inArray(staffServices.serviceId, serviceIds ?? [])),
    db.select().from(staffShifts),
    db.select().from(staffBreaks),
    db.select().from(staffAbsences).where(and(lt(staffAbsences.startAt, to), gt(staffAbsences.endAt, from))),
    db.select().from(busyRanges).where(and(lt(busyRanges.startAt, to), gt(busyRanges.endAt, from), ne(busyRanges.appointmentId, ignoreAppointmentId))),
  ]);
  const toRange = (r: { startAt: Date; endAt: Date }) => ({ start: r.startAt.getTime(), end: r.endAt.getTime() });
  return {
    salonHours: hours,
    closedHolidays: new Set(holidayRows.map((h) => h.date)),
    exceptions: exceptions.map((e) => ({ ...toRange(e), kind: e.kind, staffId: e.staffId })),
    staff: staffRows
      .filter((s) => (serviceIds ?? []).every((id) => skills.some((k) => k.staffId === s.id && k.serviceId === id)))
      .map((s) => ({
        id: s.id,
        shifts: shifts.filter((r) => r.staffId === s.id),
        breaks: breaks.filter((r) => r.staffId === s.id),
        absences: absences.filter((r) => r.staffId === s.id).map(toRange),
        busy: busy.filter((r) => r.staffId === s.id).map(toRange),
      })),
  };
}

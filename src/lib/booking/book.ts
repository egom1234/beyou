import "server-only";
import type { Db } from "@/db/client";
import { appointmentItems, appointments, busyRanges } from "@/db/schema";
import { getSettings } from "@/lib/settings";
import { findSlots, rankByLoad } from "./availability";
import { BookingError, fromDatabase } from "./errors";
import { loadAvailability, loadPlan, type ServiceSelection } from "./load";
import { busyAt, spanAt } from "./plan";
import { localDate } from "./time";

export type OnlineBooking = {
  customerId: string;
  selection: ServiceSelection[];
  staffId: string | null; // null: no preference
  start: number;
  notes: string;
  manageTokenHash: string | null;
};

/**
 * Books a slot that must be on offer right now. The check here gives friendly
 * errors; the triggers settle races between simultaneous bookings.
 */
export async function bookOnline(db: Db, request: OnlineBooking, now = Date.now()) {
  const [rules, plan] = await Promise.all([getSettings(db, "booking"), loadPlan(db, request.selection)]);
  if (rules.paused) throw new BookingError("BOOKING_PAUSED");
  const date = localDate(request.start);
  const input = await loadAvailability(db, plan.items.map((i) => i.serviceId), date, date);
  const slot = findSlots(input, plan, rules, date, now).find((s) => s.start === request.start);
  const candidates = request.staffId === null
    ? rankByLoad(input, slot?.staffIds ?? [], date)
    : (slot?.staffIds ?? []).filter((id) => id === request.staffId);

  for (const staffId of candidates) {
    const id = crypto.randomUUID();
    const span = spanAt(plan, request.start);
    try {
      await db.batch([
        db.insert(appointments).values({
          id, customerId: request.customerId, staffId, startAt: new Date(span.start), endAt: new Date(span.end),
          status: rules.autoConfirm ? "confirmed" : "pending", scheduledBy: "online", source: "online",
          priceCents: plan.priceCents, priceIsFrom: plan.priceIsFrom, durationMin: plan.durationMin,
          notes: request.notes, manageTokenHash: request.manageTokenHash,
        }),
        ...plan.items.map((item, position) => db.insert(appointmentItems).values({ ...item, appointmentId: id, position })),
        db.insert(busyRanges).values(busyAt(plan, request.start).map((r) => ({
          appointmentId: id, staffId, startAt: new Date(r.start), endAt: new Date(r.end),
        }))),
      ]);
      return { id, staffId };
    } catch (error) {
      const known = fromDatabase(error);
      if (!known) throw error;
      // Without a preference, somebody else may still be free at that time.
      if (known.code === "BOOKING_PAUSED") throw known;
    }
  }
  throw new BookingError("SLOT_TAKEN");
}

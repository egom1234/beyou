import type { APPOINTMENT_STATUSES } from "@/db/schema";
import { MINUTE } from "./time";

/** Whether customers may still cancel or move the appointment by themselves. */
export function customerCanChange(
  appointment: { status: (typeof APPOINTMENT_STATUSES)[number]; startAt: Date }, cancelNoticeMin: number, now: number,
): boolean {
  const live = appointment.status === "pending" || appointment.status === "confirmed";
  const start = appointment.startAt.getTime();
  return live && start > now && start - now >= cancelNoticeMin * MINUTE;
}

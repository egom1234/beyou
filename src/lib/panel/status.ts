import type { APPOINTMENT_STATUSES } from "@/db/schema";

export type Status = (typeof APPOINTMENT_STATUSES)[number];

export const STATUS_NAMES: Record<Status, string> = {
  pending: "Pendiente", confirmed: "Confirmada", in_progress: "En curso",
  completed: "Completada", cancelled: "Cancelada", no_show: "No presentado",
};

/** Cancelling is final because it frees the time; the other end states can be corrected. */
export const NEXT_STATUSES: Record<Status, Status[]> = {
  pending: ["confirmed", "cancelled"],
  confirmed: ["in_progress", "completed", "no_show", "cancelled"],
  in_progress: ["completed", "confirmed"],
  completed: ["confirmed"],
  no_show: ["confirmed"],
  cancelled: [],
};

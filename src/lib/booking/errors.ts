export type BookingErrorCode = "INVALID_SERVICES" | "SLOT_TAKEN" | "CLOSED" | "BOOKING_PAUSED" | "TOO_LATE" | "TOO_MANY";

export class BookingError extends Error {
  constructor(readonly code: BookingErrorCode) {
    super(code);
    this.name = "BookingError";
  }
}

/** Recognises errors raised by the database triggers; returns null for any other. */
export function fromDatabase(error: unknown): BookingError | null {
  const text = error instanceof Error ? `${error.message} ${String(error.cause ?? "")}` : String(error);
  const code = (["SLOT_TAKEN", "CLOSED", "BOOKING_PAUSED"] as const).find((c) => new RegExp(`\\b${c}\\b`).test(text));
  return code ? new BookingError(code) : null;
}

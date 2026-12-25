"use server";

import { type ContactErrors, contactErrors, contactSchema } from "@/lib/booking/contact";
import { requestEvent } from "@/lib/booking/event-request";
import { screen, type Screened } from "@/lib/booking/screen";
import { deliverSoon } from "@/lib/email/deliver";
import { type EventErrors, eventErrors, type EventInput, eventSchema } from "@/lib/events";

export type EventResult = { ok: true } | { ok: false; code: "INVALID" | "SPAM"; errors?: ContactErrors & EventErrors };

export async function submitEvent(input: Screened & { event: EventInput }): Promise<EventResult> {
  const event = eventSchema.safeParse(input.event);
  if (!event.success) {
    // Report every mistake at once, not first the event and then the contact details.
    const contact = contactSchema.safeParse(input.contact);
    return { ok: false, code: "INVALID", errors: { ...eventErrors(event.error), ...(contact.success ? {} : contactErrors(contact.error)) } };
  }
  const screened = await screen(input);
  if (!screened.ok) return screened;
  await requestEvent(screened.db, event.data, screened.contact);
  await deliverSoon();
  return { ok: true };
}

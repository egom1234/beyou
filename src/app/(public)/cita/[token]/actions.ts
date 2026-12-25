"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "@/db/client";
import { dateSchema } from "@/lib/booking/contact";
import { BookingError, type BookingErrorCode } from "@/lib/booking/errors";
import { cancelByCustomer, rescheduleByCustomer, rescheduleWeek } from "@/lib/booking/manage";
import { deliverSoon } from "@/lib/email/deliver";
import type { Week } from "@/lib/booking/week";

export async function cancelAppointment(token: string): Promise<void> {
  try {
    await cancelByCustomer(await getDb(), token);
    await deliverSoon();
  } catch (error) {
    if (!(error instanceof BookingError)) throw error; // the page explains why it is too late
  }
  revalidatePath("/cita/[token]", "page");
  redirect(`/cita/${encodeURIComponent(token)}`);
}

export async function getRescheduleWeek(token: string, from: string): Promise<Week | null> {
  if (!dateSchema.safeParse(from).success) return null;
  try {
    return await rescheduleWeek(await getDb(), token, from);
  } catch (error) {
    if (error instanceof BookingError) return null;
    throw error;
  }
}

export async function moveAppointment(token: string, start: number): Promise<BookingErrorCode | null> {
  if (!Number.isSafeInteger(start) || Math.abs(start) > 8.64e15) return "SLOT_TAKEN";
  try {
    await rescheduleByCustomer(await getDb(), token, start);
    await deliverSoon();
    return null;
  } catch (error) {
    if (error instanceof BookingError) return error.code;
    throw error;
  }
}

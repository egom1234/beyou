"use server";

import { z } from "zod";
import { getDb, getEnv } from "@/db/client";
import { type ContactErrors, dateSchema, selectionSchema } from "@/lib/booking/contact";
import { BookingError, type BookingErrorCode } from "@/lib/booking/errors";
import { loadPlan } from "@/lib/booking/load";
import { createPublicBooking, joinWaitlist } from "@/lib/booking/public";
import { screen, type Screened } from "@/lib/booking/screen";
import { findWeek, type Week } from "@/lib/booking/week";
import { deliverSoon } from "@/lib/email/deliver";
import { getSettings } from "@/lib/settings";

export type Choice = { selection: { serviceId: string; extraIds: string[] }[]; staffId: string | null };
type Submission = Choice & Screened;
type Failure = { ok: false; code: BookingErrorCode | "INVALID" | "SPAM"; errors?: ContactErrors };

const choice = { selection: selectionSchema, staffId: z.string().max(64).nullable() };
const weekSchema = z.object({ ...choice, from: dateSchema.nullable() });
const bookingSchema = z.object({ ...choice, start: z.number().int() });
const waitlistSchema = z.object({ ...choice, fromDate: dateSchema, toDate: dateSchema }).refine((v) => v.fromDate <= v.toDate);

export async function getWeek(input: Choice & { from: string | null }): Promise<Week | null> {
  const parsed = weekSchema.safeParse(input);
  if (!parsed.success) return null;
  const { selection, staffId, from } = parsed.data;
  const db = await getDb();
  try {
    const [plan, rules] = await Promise.all([loadPlan(db, selection), getSettings(db, "booking")]);
    return await findWeek(db, plan, rules, { from, staffId });
  } catch (error) {
    if (error instanceof BookingError) return null;
    throw error;
  }
}

export async function submitBooking(input: Submission & { start: number }): Promise<Failure | { ok: true; token: string }> {
  const booking = bookingSchema.safeParse(input);
  if (!booking.success) return { ok: false, code: "INVALID" };
  const screened = await screen(input);
  if (!screened.ok) return screened;
  try {
    const { token } = await createPublicBooking(screened.db, (await getEnv()).AUTH_SECRET, { ...booking.data, contact: screened.contact });
    await deliverSoon();
    return { ok: true, token };
  } catch (error) {
    if (error instanceof BookingError) return { ok: false, code: error.code };
    throw error;
  }
}

export async function submitWaitlist(input: Submission & { fromDate: string; toDate: string }): Promise<Failure | { ok: true }> {
  const request = waitlistSchema.safeParse(input);
  if (!request.success) return { ok: false, code: "INVALID" };
  const screened = await screen(input);
  if (!screened.ok) return screened;
  try {
    await joinWaitlist(screened.db, { ...request.data, contact: screened.contact });
    return { ok: true };
  } catch (error) {
    if (error instanceof BookingError) return { ok: false, code: error.code };
    throw error;
  }
}

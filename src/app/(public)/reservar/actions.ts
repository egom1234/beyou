"use server";

import { headers } from "next/headers";
import { z } from "zod";
import { getDb, getEnv } from "@/db/client";
import { type ContactErrors, contactErrors, type ContactInput, contactSchema, dateSchema, selectionSchema } from "@/lib/booking/contact";
import { BookingError, type BookingErrorCode } from "@/lib/booking/errors";
import { loadPlan } from "@/lib/booking/load";
import { createPublicBooking, joinWaitlist } from "@/lib/booking/public";
import { findWeek, type Week } from "@/lib/booking/week";
import { deliverSoon } from "@/lib/email/deliver";
import { withinLimits } from "@/lib/rate-limit";
import { getSettings } from "@/lib/settings";
import { passesTurnstile } from "@/lib/turnstile";

export type Choice = { selection: { serviceId: string; extraIds: string[] }[]; staffId: string | null };
export type Submission = Choice & { contact: ContactInput; website: string; turnstile: string };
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

/** Validates contact details, then checks for spam. */
async function screen(input: Submission) {
  const contact = contactSchema.safeParse(input.contact);
  if (!contact.success) return { ok: false, code: "INVALID", errors: contactErrors(contact.error) } as const;
  const ip = (await headers()).get("cf-connecting-ip") ?? "local";
  const db = await getDb();
  const human = input.website === "" // hidden field that only bots fill in
    && await withinLimits(db, [[`booking-ip:${ip}`, 15]])
    && await passesTurnstile((await getEnv()).TURNSTILE_SECRET_KEY, String(input.turnstile), ip);
  return human ? { ok: true, contact: contact.data, db } as const : { ok: false, code: "SPAM" } as const;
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

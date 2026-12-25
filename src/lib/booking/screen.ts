import "server-only";
import { headers } from "next/headers";
import { getDb, getEnv } from "@/db/client";
import { withinLimits } from "@/lib/rate-limit";
import { passesTurnstile } from "@/lib/turnstile";
import { contactErrors, type ContactInput, contactSchema } from "./contact";

export type Screened = { contact: ContactInput; website: string; turnstile: string };

/** Validates contact details, then checks for spam. Every public form goes through here. */
export async function screen(input: Screened) {
  const contact = contactSchema.safeParse(input.contact);
  if (!contact.success) return { ok: false, code: "INVALID", errors: contactErrors(contact.error) } as const;
  const ip = (await headers()).get("cf-connecting-ip") ?? "local";
  const db = await getDb();
  const human = input.website === "" // hidden field that only bots fill in
    && await withinLimits(db, [[`booking-ip:${ip}`, 15]])
    && await passesTurnstile((await getEnv()).TURNSTILE_SECRET_KEY, String(input.turnstile), ip);
  return human ? { ok: true, contact: contact.data, db } as const : { ok: false, code: "SPAM" } as const;
}

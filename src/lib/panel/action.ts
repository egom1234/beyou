import "server-only";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { type Db, getDb } from "@/db/client";
import { getActor } from "@/lib/auth/actor";
import { type Actor, ForbiddenError } from "@/lib/auth/permissions";
import { dateSchema } from "@/lib/booking/contact";
import { BookingError } from "@/lib/booking/errors";
import { localToUtc } from "@/lib/booking/time";
import { deliverSoon } from "@/lib/email/deliver";
import { PanelError } from "./core";
import type { ActionResult } from "./result";

/**
 * Wraps every panel action: finds who is signed in, turns expected errors into
 * messages and refreshes the panel. The functions it calls check permissions.
 */
export async function panelAction(run: (db: Db, actor: Actor) => Promise<{ message?: string; redirect?: string } | void>): Promise<ActionResult> {
  const actor = await getActor();
  if (!actor) return { ok: false, error: "Tu sesión ha caducado. Vuelve a entrar." };
  try {
    const result = await run(await getDb(), actor);
    revalidatePath("/admin", "layout");
    await deliverSoon();
    return { ok: true, ...result };
  } catch (error) {
    if (error instanceof z.ZodError) return { ok: false, error: [...new Set(error.issues.map((i) => i.message))].join(" ") };
    if (error instanceof PanelError || error instanceof ForbiddenError) return { ok: false, error: error.message };
    if (error instanceof BookingError) return { ok: false, error: "Revisa los servicios elegidos: alguno ha cambiado o falta." };
    throw error;
  }
}

/** "HH:MM" to minutes from midnight. */
export const timeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Escribe una hora válida.")
  .transform((v) => Number(v.slice(0, 2)) * 60 + Number(v.slice(3)));

/** "28,50" to 2850 cents. */
export const eurosSchema = z.string().trim().regex(/^\d{1,5}([.,]\d{1,2})?$/, "Escribe el precio con números, por ejemplo 28,50.")
  .transform((v) => Math.round(Number(v.replace(",", ".")) * 100));

export const instantSchema = z.object({ date: dateSchema, time: timeSchema }).transform((v) => localToUtc(v.date, v.time));
export const jsonField = <T extends z.ZodType>(schema: T) => z.string().transform((text, ctx) => {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    ctx.addIssue({ code: "custom", message: "Datos no válidos. Recarga la página." });
    return z.NEVER;
  }
}).pipe(schema as z.ZodType<z.output<T>, unknown>);
export const checkbox = z.literal("on").optional().transform((v) => v === "on");
export const fields = (form: FormData) => Object.fromEntries(form);

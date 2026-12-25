import { z } from "zod";
import { EVENT_KINDS } from "@/db/schema";
import { dateSchema } from "@/lib/booking/contact";
import { localDate } from "@/lib/booking/time";

export const EVENT_NAMES: Record<(typeof EVENT_KINDS)[number], string> = { wedding: "Boda", ceremony: "Ceremonia", communion: "Comunión", other: "Otro evento" };

const optional = (value: string) => value.trim() || null;
/** Only the kind is required: many people write before the details are settled. */
export const eventSchema = z.object({
  kind: z.enum(EVENT_KINDS, "Elige el tipo de evento."),
  date: z.string().transform(optional).pipe(dateSchema.nullable().catch("")).refine((v) => v !== "", "Escribe una fecha válida.")
    .refine((v) => !v || v >= localDate(Date.now()), "Esa fecha ya ha pasado."),
  place: z.string().trim().max(120, "Escribe un lugar más corto."),
  people: z.string().transform(optional).refine((v) => v === null || (/^\d{1,3}$/.test(v) && Number(v) > 0), "Escribe un número, por ejemplo 4.")
    .transform((v) => (v === null ? null : Number(v))),
});
export type EventInput = { kind: string; date: string; place: string; people: string };
export type EventDetails = z.output<typeof eventSchema>;
export type EventErrors = Partial<Record<keyof EventInput, string>>;

export function eventErrors(error: z.ZodError): EventErrors {
  const errors: EventErrors = {};
  for (const issue of error.issues) errors[issue.path[0] as keyof EventInput] ??= issue.message;
  return errors;
}

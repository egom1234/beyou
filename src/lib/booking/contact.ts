import { z } from "zod";

/** Spanish numbers may omit the prefix. Returns E.164, or null when invalid. */
export function normalizePhone(input: string): string | null {
  const compact = input.replace(/[\s().-]/g, "").replace(/^00/, "+");
  if (/^[6-9]\d{8}$/.test(compact)) return `+34${compact}`;
  if (/^\+34/.test(compact)) return /^\+34[6-9]\d{8}$/.test(compact) ? compact : null;
  return /^\+[1-9]\d{7,14}$/.test(compact) ? compact : null;
}

export const contactSchema = z.object({
  name: z.string().trim().min(2, "Escribe tu nombre.").max(80, "El nombre es demasiado largo.")
    .refine((v) => !/:\/\/|www\./i.test(v), "Escribe solo tu nombre."), // it appears in emails: no links
  phone: z.string().transform((value, ctx) => {
    const phone = normalizePhone(value);
    if (phone) return phone;
    ctx.addIssue({ code: "custom", message: "Escribe un teléfono válido, por ejemplo 612 345 678." });
    return z.NEVER;
  }),
  email: z.string().trim().toLowerCase().max(200).pipe(z.email("Escribe un email válido, por ejemplo ana@correo.com.")),
  notes: z.string().trim().max(500, "Las notas no pueden pasar de 500 caracteres."),
  privacy: z.literal(true, "Para continuar, acepta la política de privacidad."),
  marketing: z.boolean(),
});
export type ContactInput = z.input<typeof contactSchema>;
export type Contact = z.output<typeof contactSchema>;
export type ContactErrors = Partial<Record<keyof ContactInput, string>>;

export function contactErrors(error: z.ZodError): ContactErrors {
  const errors: ContactErrors = {};
  for (const issue of error.issues) {
    const field = issue.path.at(-1) as keyof ContactInput;
    errors[field] ??= issue.message;
  }
  return errors;
}

export const selectionSchema = z.array(z.object({
  serviceId: z.string().min(1).max(64),
  extraIds: z.array(z.string().max(80)).max(10),
})).min(1).max(5);
export const dateSchema = z.iso.date();

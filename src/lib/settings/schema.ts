import { z } from "zod";

export const bookingSettings = z.object({
  paused: z.boolean().default(false),
  slotIntervalMin: z.number().int().min(5).max(120).default(15),
  minNoticeMin: z.number().int().min(0).default(120),
  maxAdvanceDays: z.number().int().min(1).max(365).default(60),
  cancelNoticeMin: z.number().int().min(0).default(24 * 60),
  autoConfirm: z.boolean().default(true),
  allergyNotice: z.string().default(
    "Si vas a hacerte un tinte, consulta antes con el salón la prueba de alergia. No nos envíes datos de salud por este formulario.",
  ),
});

export const businessSettings = z.object({
  name: z.string().default("Be you."),
  street: z.string().default("Carrer de Francesc Eiximenis 26"),
  postalCode: z.string().default("08150"),
  city: z.string().default("Parets del Vallès"),
  province: z.string().default("Barcelona"),
  phone: z.string().default("+34651735956"),
  whatsapp: z.string().default("34651735956"),
  instagram: z.string().default("beyou.hairsalon"),
  email: z.string().default(""), // pending: the salon has not confirmed one
});

export const settingsSchemas = { booking: bookingSettings, business: businessSettings };
export type SettingsKey = keyof typeof settingsSchemas;
export type Settings<K extends SettingsKey> = z.infer<(typeof settingsSchemas)[K]>;

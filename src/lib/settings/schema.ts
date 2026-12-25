import { z } from "zod";

export const bookingSettings = z.object({
  paused: z.boolean().default(false),
  slotIntervalMin: z.number().int().min(5).max(120).default(15),
  minNoticeMin: z.number().int().min(0).default(120),
  maxAdvanceDays: z.number().int().min(1).max(365).default(60),
  cancelNoticeMin: z.number().int().min(0).default(24 * 60),
  autoConfirm: z.boolean().default(true),
  allergyNotice: z.string().default(
    "Si vas a hacerte un tinte, consulta antes con el salón la prueba de alergia. No nos envíes datos de salud por la web.",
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

export const siteSettings = z.object({
  /** While false, pages say they are a draft and ask search engines not to list them. */
  published: z.boolean().default(false),
  legalName: z.string().default(""), // pending
  taxId: z.string().default(""), // pending
});

export const settingsSchemas = { booking: bookingSettings, business: businessSettings, site: siteSettings };
export type SettingsKey = keyof typeof settingsSchemas;
export type Settings<K extends SettingsKey> = z.infer<(typeof settingsSchemas)[K]>;

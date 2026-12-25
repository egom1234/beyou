"use server";

import { z } from "zod";
import { getEnv } from "@/db/client";
import { signOut } from "@/lib/auth";
import { dateSchema } from "@/lib/booking/contact";
import { checkbox, eurosSchema, fields, jsonField, panelAction } from "@/lib/panel/action";
import { emailConfig } from "@/lib/email/deliver";
import { createSender, deleteStored } from "@/lib/email/sender";
import * as customers from "@/lib/panel/customers";
import * as emails from "@/lib/panel/emails";
import type { ActionResult } from "@/lib/panel/result";
import * as services from "@/lib/panel/services";
import * as config from "@/lib/panel/settings";
import * as team from "@/lib/panel/team";
import * as users from "@/lib/panel/users";
import { bookingSettings, businessSettings } from "@/lib/settings/schema";
import { getSettings } from "@/lib/settings";

const step = (value: number) => (value < 0 ? -1 : 1);
const int = z.coerce.number("Escribe un número.").int();

// --- Customers ---------------------------------------------------------------
export async function saveCustomer(id: string | null, form: FormData): Promise<ActionResult> {
  return panelAction(async (db, actor) => {
    const input = customers.customerSchema.parse(fields(form));
    if (id) return void await customers.updateCustomer(db, actor, id, input);
    return { redirect: `/admin/clientes/${await customers.createCustomer(db, actor, input)}` };
  });
}
export async function toggleMarketing(id: string, granted: boolean): Promise<ActionResult> {
  return panelAction((db, actor) => customers.setMarketing(db, actor, id, granted === true));
}
export async function addFormula(id: string, form: FormData): Promise<ActionResult> {
  return panelAction((db, actor) => customers.addFormula(db, actor, id, String(form.get("formula") ?? "")));
}
export async function deleteFormula(id: string, formulaId: string): Promise<ActionResult> {
  return panelAction((db, actor) => customers.deleteFormula(db, actor, id, formulaId));
}
export async function mergeCustomer(keepId: string, duplicateId: string): Promise<ActionResult> {
  return panelAction((db, actor) => customers.mergeCustomers(db, actor, keepId, duplicateId));
}
export async function anonymizeCustomer(id: string): Promise<ActionResult> {
  return panelAction(async (db, actor) => {
    const emailIds = await customers.anonymizeCustomer(db, actor, id);
    await deleteStored((await getEnv()).IMAGES_BUCKET, emailIds);
    return { redirect: "/admin/clientes" };
  });
}

// --- Services ----------------------------------------------------------------
const serviceForm = z.object({
  categoryId: z.string(), name: z.string(), description: z.string(), price: eurosSchema, priceType: z.string(), cleanupMin: int,
  releaseDuringWait: checkbox, allergyNotice: checkbox, active: checkbox, provisional: checkbox,
  phases: jsonField(z.array(z.unknown())), extras: jsonField(z.array(z.object({ id: z.string().nullable(), name: z.string(), price: eurosSchema, extraMin: z.number("Escribe los minutos del suplemento.") }))),
});
export async function saveService(id: string | null, form: FormData): Promise<ActionResult> {
  return panelAction(async (db, actor) => {
    const { price, extras, ...rest } = serviceForm.parse(fields(form));
    const input = services.serviceSchema.parse({
      ...rest, priceCents: price, extras: extras.map(({ price: priceCents, ...extra }) => ({ ...extra, priceCents })), staffIds: form.getAll("staffIds"),
    });
    const saved = await services.saveService(db, actor, id, input);
    return { message: "Servicio guardado.", ...(id ? {} : { redirect: `/admin/servicios/${saved}` }) };
  });
}
export async function moveService(id: string, by: number): Promise<ActionResult> {
  return panelAction((db, actor) => services.moveService(db, actor, id, step(by)));
}
export async function moveCategory(id: string, by: number): Promise<ActionResult> {
  return panelAction((db, actor) => services.moveCategory(db, actor, id, step(by)));
}
export async function saveCategory(id: string | null, form: FormData): Promise<ActionResult> {
  return panelAction((db, actor) => services.saveCategory(db, actor, id, String(form.get("name") ?? "")));
}
export async function deleteCategory(id: string): Promise<ActionResult> {
  return panelAction((db, actor) => services.deleteCategory(db, actor, id));
}

// --- Team --------------------------------------------------------------------
const staffForm = z.object({
  name: z.string(), bio: z.string(), color: z.string(), active: checkbox, onlineBookable: checkbox, provisional: checkbox,
  shifts: jsonField(team.weekSchema), breaks: jsonField(team.weekSchema),
});
export async function saveStaff(id: string | null, form: FormData): Promise<ActionResult> {
  return panelAction(async (db, actor) => {
    const input = team.staffSchema.parse({ ...staffForm.parse(fields(form)), serviceIds: form.getAll("serviceIds") });
    const saved = await team.saveStaff(db, actor, id, input);
    return { message: "Ficha guardada.", ...(id ? {} : { redirect: `/admin/equipo/${saved}` }) };
  });
}

// --- Settings ----------------------------------------------------------------
const businessForm = businessSettings.extend({
  name: z.string().trim().min(1, "Escribe el nombre del negocio.").max(80),
  phone: z.string().trim().regex(/^\+\d{8,15}$/, "Escribe el teléfono con prefijo y sin espacios, por ejemplo +34651735956."),
  whatsapp: z.string().trim().regex(/^\d{8,15}$/, "Escribe el WhatsApp con prefijo, solo números, por ejemplo 34651735956."),
  instagram: z.string().trim().transform((v) => v.replace(/^@/, "")).pipe(z.string().regex(/^[\w.]{1,30}$/, "El usuario de Instagram no es válido.")),
  email: z.string().trim().pipe(z.union([z.literal(""), z.email("El email no es válido.")])),
});
export async function saveBusiness(form: FormData): Promise<ActionResult> {
  return panelAction(async (db, actor) => config.saveSettings(db, actor, "business", businessForm.parse(fields(form))));
}
const rulesForm = z.object({
  slotIntervalMin: int, minNoticeHours: z.coerce.number().min(0).max(720), maxAdvanceDays: int, cancelNoticeHours: z.coerce.number().min(0).max(720),
  confirmation: z.enum(["auto", "manual"]), allergyNotice: z.string().trim().min(1, "Escribe el aviso de alergia.").max(500),
});
export async function saveSite(form: FormData): Promise<ActionResult> {
  return panelAction(async (db, actor) => config.saveSettings(db, actor, "site", z.object({
    published: checkbox, legalName: z.string().trim().max(120), taxId: z.string().trim().max(20),
  }).parse(fields(form))));
}
export async function saveRules(form: FormData): Promise<ActionResult> {
  return panelAction(async (db, actor) => {
    const v = rulesForm.parse(fields(form));
    await config.saveSettings(db, actor, "booking", bookingSettings.parse({
      ...(await getSettings(db, "booking")), // keeps the pause button as it is
      slotIntervalMin: v.slotIntervalMin, minNoticeMin: Math.round(v.minNoticeHours * 60), maxAdvanceDays: v.maxAdvanceDays,
      cancelNoticeMin: Math.round(v.cancelNoticeHours * 60), autoConfirm: v.confirmation === "auto", allergyNotice: v.allergyNotice,
    }));
  });
}
export async function saveHours(form: FormData): Promise<ActionResult> {
  return panelAction(async (db, actor) => config.saveSalonHours(db, actor, jsonField(team.weekSchema).parse(form.get("hours"))));
}
export async function saveHoliday(form: FormData): Promise<ActionResult> {
  return panelAction(async (db, actor) => {
    const holiday = z.object({ date: dateSchema, name: z.string().trim().min(1, "Escribe el nombre del festivo.").max(80), scope: z.enum(["national", "catalonia", "local"]) }).parse(fields(form));
    await config.saveHoliday(db, actor, { ...holiday, closed: true });
    return { message: "Festivo añadido." };
  });
}
export async function deleteHoliday(date: string): Promise<ActionResult> {
  return panelAction((db, actor) => config.deleteHoliday(db, actor, date));
}

// --- Gallery -----------------------------------------------------------------
const photoForm = z.object({
  file: z.instanceof(File, { message: "Elige una foto." }), width: int.min(1).max(5000), height: int.min(1).max(5000),
}).transform(async ({ file, width, height }) => ({ bytes: new Uint8Array(await file.arrayBuffer()), width, height }));
export async function uploadImage(form: FormData): Promise<ActionResult> {
  return panelAction(async (db, actor) => {
    const photo = await photoForm.parseAsync(fields(form));
    await config.addImage(db, (await getEnv()).IMAGES_BUCKET, actor, { ...photo, alt: String(form.get("alt") ?? "") });
    return { message: "Foto añadida." };
  });
}
export async function uploadStaffPhoto(staffId: string, form: FormData): Promise<ActionResult> {
  return panelAction(async (db, actor) => {
    await config.setStaffPhoto(db, (await getEnv()).IMAGES_BUCKET, actor, staffId, await photoForm.parseAsync(fields(form)));
    return { message: "Foto guardada." };
  });
}
export async function removeStaffPhoto(staffId: string): Promise<ActionResult> {
  return panelAction(async (db, actor) => config.setStaffPhoto(db, (await getEnv()).IMAGES_BUCKET, actor, staffId, null));
}
export async function updateImage(id: string, form: FormData): Promise<ActionResult> {
  return panelAction((db, actor) => config.updateImage(db, actor, id, String(form.get("alt") ?? "")));
}
export async function moveImage(id: string, by: number): Promise<ActionResult> {
  return panelAction((db, actor) => config.moveImage(db, actor, id, step(by)));
}
export async function deleteImage(id: string): Promise<ActionResult> {
  return panelAction(async (db, actor) => config.deleteImage(db, (await getEnv()).IMAGES_BUCKET, actor, id));
}

// --- Users -------------------------------------------------------------------
export async function saveUser(id: string | null, form: FormData): Promise<ActionResult> {
  return panelAction(async (db, actor) => {
    const { active, ...rest } = z.object({ name: z.string(), email: z.string(), role: z.string(), staffId: z.string(), active: checkbox }).parse(fields(form));
    const password = String(form.get("password") ?? "");
    await users.saveUser(db, actor, id, users.userSchema.parse({ ...rest, active }), password ? users.passwordSchema.parse(password) : null);
    return { message: "Usuario guardado." };
  });
}
export async function changePassword(form: FormData): Promise<ActionResult> {
  const result = await panelAction((db, actor) =>
    users.changeOwnPassword(db, actor, String(form.get("current") ?? ""), users.passwordSchema.parse(form.get("next"))));
  if (result.ok) await signOut({ redirectTo: "/admin/login" });
  return result;
}

// --- Emails ------------------------------------------------------------------
export async function saveEmail(key: string, form: FormData): Promise<ActionResult> {
  return panelAction((db, actor) => emails.saveTemplate(db, actor, emails.templateKey.parse(key), emails.templateSchema.parse(fields(form))));
}
export async function resetEmail(key: string): Promise<ActionResult> {
  return panelAction((db, actor) => emails.resetTemplate(db, actor, emails.templateKey.parse(key)));
}
export async function testEmail(key: string): Promise<ActionResult> {
  return panelAction(async (db, actor) => {
    const env = await getEnv();
    await emails.sendTest(db, actor, createSender(env), emailConfig(env).siteUrl, emails.templateKey.parse(key));
  });
}

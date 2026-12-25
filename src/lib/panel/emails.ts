import "server-only";
import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/db/client";
import { emailLog, emailTemplates } from "@/db/schema";
import { type Actor, assertCan } from "@/lib/auth/permissions";
import { formatPhone } from "@/lib/booking/format";
import { getTemplate } from "@/lib/email/queue";
import { type EmailMessage, type EmailSender, OUTBOX } from "@/lib/email/sender";
import { fill, type TemplateKey, TEMPLATE_KEYS, TEMPLATES, toHtml, unknownPlaceholders, type Values } from "@/lib/email/templates";
import { getSettings } from "@/lib/settings";
import { audit, PanelError, writeAll } from "./core";

export const templateSchema = z.object({
  subject: z.string().trim().min(1, "Escribe el asunto.").max(150).refine((s) => !s.includes("{enlace}"), "El enlace no puede ir en el asunto."),
  body: z.string().transform((v) => v.replace(/\r\n/g, "\n").trim()).pipe(z.string().min(1, "Escribe el texto.").max(4000)),
}).superRefine((value, ctx) => {
  const unknown = unknownPlaceholders(`${value.subject}\n${value.body}`);
  if (unknown.length) ctx.addIssue({ code: "custom", message: `Estos campos no existen: ${unknown.join(", ")}.` });
});
export const templateKey = z.enum(TEMPLATE_KEYS as [TemplateKey, ...TemplateKey[]]);

export async function listTemplates(db: Db, actor: Actor) {
  assertCan(actor, "settings:manage");
  const saved = await db.select().from(emailTemplates);
  return TEMPLATE_KEYS.map((key) => {
    const custom = saved.find((s) => s.key === key);
    return { key, name: TEMPLATES[key].name, subject: custom?.subject ?? TEMPLATES[key].subject, body: custom?.body ?? TEMPLATES[key].body, edited: Boolean(custom) };
  });
}
export async function saveTemplate(db: Db, actor: Actor, key: TemplateKey, input: z.output<typeof templateSchema>): Promise<void> {
  assertCan(actor, "settings:manage");
  await writeAll(db, [
    db.insert(emailTemplates).values({ key, ...input }).onConflictDoUpdate({ target: emailTemplates.key, set: input }),
    audit(db, actor, "email-template", key, "edit"),
  ]);
}
export async function resetTemplate(db: Db, actor: Actor, key: TemplateKey): Promise<void> {
  assertCan(actor, "settings:manage");
  await writeAll(db, [db.delete(emailTemplates).where(eq(emailTemplates.key, key)), audit(db, actor, "email-template", key, "reset")]);
}

/** Sends the saved text, with made-up details, to the person asking. */
export async function sendTest(db: Db, actor: Actor, sender: EmailSender, siteUrl: string, key: TemplateKey): Promise<void> {
  assertCan(actor, "settings:manage");
  const [{ subject, body }, business] = await Promise.all([getTemplate(db, key), getSettings(db, "business")]);
  const values: Values = {
    nombre: actor.name, fecha: "martes, 2 de febrero", hora: "10:00", servicios: "Corte mujer", profesional: "Profesional 1", precio: "28 €", negocio: business.name,
    direccion: `${business.street}, ${business.postalCode} ${business.city}`, telefono: formatPhone(business.phone), enlace: siteUrl,
  };
  const [log] = await db.insert(emailLog).values({ dedupeKey: `test:${crypto.randomUUID()}`, template: key, status: "sending" }).returning();
  try {
    await sender.send({ id: log!.id, to: actor.email, subject: `[Prueba] ${fill(subject, values)}`, text: fill(body, values), html: toHtml(body, values, siteUrl) });
    await db.update(emailLog).set({ status: sender.outcome }).where(eq(emailLog.id, log!.id));
  } catch (error) {
    await db.update(emailLog).set({ status: "failed", error: String(error).slice(0, 200) }).where(eq(emailLog.id, log!.id));
    throw new PanelError(`No se ha podido enviar. Respuesta del proveedor: ${String(error).slice(0, 150)}`);
  }
}

export async function listEmails(db: Db, actor: Actor) {
  assertCan(actor, "settings:manage");
  return db.select().from(emailLog).orderBy(desc(emailLog.createdAt)).limit(40);
}
export async function readOutbox(bucket: R2Bucket, actor: Actor, id: string): Promise<EmailMessage | null> {
  assertCan(actor, "settings:manage");
  const object = /^[0-9a-f-]{36}$/.test(id) ? await bucket.get(`${OUTBOX}${id}.json`) : null;
  return object ? object.json<EmailMessage>() : null;
}

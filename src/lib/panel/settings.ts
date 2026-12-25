import "server-only";
import { asc, desc, eq, max } from "drizzle-orm";
import type { Db } from "@/db/client";
import { holidays, images, salonHours, settings, staff, waitlist, customers, services } from "@/db/schema";
import { type Actor, assertCan } from "@/lib/auth/permissions";
import { type Settings, type SettingsKey, settingsSchemas } from "@/lib/settings/schema";
import type { WeeklyRange } from "@/lib/booking/availability";
import { audit, PanelError, writeAll } from "./core";

export async function saveSettings<K extends SettingsKey>(db: Db, actor: Actor, key: K, input: Settings<K>): Promise<void> {
  assertCan(actor, "settings:manage");
  const value = settingsSchemas[key].parse(input);
  await writeAll(db, [
    db.insert(settings).values({ key, value }).onConflictDoUpdate({ target: settings.key, set: { value, updatedAt: new Date() } }),
    audit(db, actor, "settings", key, "edit"),
  ]);
}

export async function getSalonHours(db: Db): Promise<WeeklyRange[]> {
  return db.select({ weekday: salonHours.weekday, startMin: salonHours.startMin, endMin: salonHours.endMin })
    .from(salonHours).orderBy(asc(salonHours.weekday), asc(salonHours.startMin));
}
export async function saveSalonHours(db: Db, actor: Actor, ranges: WeeklyRange[]): Promise<void> {
  assertCan(actor, "settings:manage");
  await writeAll(db, [
    db.delete(salonHours), ...ranges.map((r) => db.insert(salonHours).values(r)), audit(db, actor, "settings", "hours", "edit"),
  ]);
}

export async function listHolidays(db: Db) {
  return db.select().from(holidays).orderBy(asc(holidays.date));
}
export async function saveHoliday(db: Db, actor: Actor, holiday: typeof holidays.$inferInsert): Promise<void> {
  assertCan(actor, "settings:manage");
  await writeAll(db, [
    db.insert(holidays).values(holiday).onConflictDoUpdate({ target: holidays.date, set: holiday }),
    audit(db, actor, "holiday", holiday.date, "save", { closed: holiday.closed }),
  ]);
}
export async function deleteHoliday(db: Db, actor: Actor, date: string): Promise<void> {
  assertCan(actor, "settings:manage");
  await writeAll(db, [db.delete(holidays).where(eq(holidays.date, date)), audit(db, actor, "holiday", date, "delete")]);
}

// --- Gallery -----------------------------------------------------------------
export const MAX_IMAGE_BYTES = 4 * 1024 * 1024;

/** The browser sends WebP or JPEG. Checks the real contents, not the declared type. */
export function imageType(bytes: Uint8Array): "image/webp" | "image/jpeg" | null {
  const text = (from: number, to: number) => String.fromCharCode(...bytes.slice(from, to));
  if (text(0, 4) === "RIFF" && text(8, 12) === "WEBP") return "image/webp";
  return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff ? "image/jpeg" : null;
}

type NewImage = { bytes: Uint8Array; alt: string; width: number; height: number };
async function storeImage(bucket: R2Bucket, input: NewImage) {
  const type = imageType(input.bytes);
  if (!type || input.bytes.length > MAX_IMAGE_BYTES) throw new PanelError("La foto no es válida o pesa demasiado.");
  const alt = input.alt.trim();
  if (!alt || alt.length > 200) throw new PanelError("Describe la foto en una frase: la leen las personas ciegas y Google.");
  const id = crypto.randomUUID();
  await bucket.put(id, input.bytes, { httpMetadata: { contentType: type } });
  return { id, key: id, alt, width: input.width, height: input.height };
}

export async function addImage(db: Db, bucket: R2Bucket, actor: Actor, input: NewImage): Promise<void> {
  assertCan(actor, "settings:manage");
  const [last] = await db.select({ n: max(images.sortOrder) }).from(images);
  const image = await storeImage(bucket, input);
  await writeAll(db, [
    db.insert(images).values({ ...image, inGallery: true, sortOrder: (last?.n ?? 0) + 1 }), audit(db, actor, "image", image.id, "create"),
  ]);
}

/** Replaces the photo of one stylist, or removes it when there is none. */
export async function setStaffPhoto(db: Db, bucket: R2Bucket, actor: Actor, staffId: string, input: Omit<NewImage, "alt"> | null): Promise<void> {
  assertCan(actor, "team:manage");
  const person = await db.query.staff.findFirst({ where: eq(staff.id, staffId) });
  if (!person) throw new PanelError("Esta ficha ya no existe.");
  const image = input && await storeImage(bucket, { ...input, alt: person.name });
  await writeAll(db, [
    ...(image ? [db.insert(images).values(image)] : []),
    db.update(staff).set({ imageId: image?.id ?? null }).where(eq(staff.id, staffId)),
    ...(person.imageId ? [db.delete(images).where(eq(images.id, person.imageId))] : []),
    audit(db, actor, "staff", staffId, image ? "photo" : "delete-photo"),
  ]);
  if (person.imageId) await bucket.delete(person.imageId);
}
export async function listImages(db: Db) {
  return db.select().from(images).where(eq(images.inGallery, true)).orderBy(asc(images.sortOrder));
}
export async function updateImage(db: Db, actor: Actor, id: string, alt: string): Promise<void> {
  assertCan(actor, "settings:manage");
  if (!alt.trim() || alt.length > 200) throw new PanelError("Escribe una descripción.");
  await db.update(images).set({ alt: alt.trim() }).where(eq(images.id, id));
}
export async function moveImage(db: Db, actor: Actor, id: string, step: -1 | 1): Promise<void> {
  assertCan(actor, "settings:manage");
  const list = await listImages(db);
  const from = list.findIndex((i) => i.id === id);
  const a = list[from], b = list[from + step];
  if (!a || !b) return;
  await writeAll(db, [
    db.update(images).set({ sortOrder: b.sortOrder }).where(eq(images.id, a.id)),
    db.update(images).set({ sortOrder: a.sortOrder }).where(eq(images.id, b.id)),
  ]);
}
export async function deleteImage(db: Db, bucket: R2Bucket, actor: Actor, id: string): Promise<void> {
  assertCan(actor, "settings:manage");
  await writeAll(db, [db.delete(images).where(eq(images.id, id)), audit(db, actor, "image", id, "delete")]);
  await bucket.delete(id);
}

// --- Waiting list ------------------------------------------------------------
export async function listWaitlist(db: Db, actor: Actor) {
  assertCan(actor, "agenda:all");
  const [rows, names] = await db.batch([
    db.select({ entry: waitlist, customerName: customers.name, phone: customers.phone, staffName: staff.name }).from(waitlist)
      .innerJoin(customers, eq(customers.id, waitlist.customerId)).leftJoin(staff, eq(staff.id, waitlist.staffId))
      .orderBy(desc(waitlist.createdAt)).limit(200),
    db.select({ id: services.id, name: services.name }).from(services),
  ]);
  return rows.map(({ entry, ...row }) => ({ ...entry, ...row, services: entry.serviceIds.map((id) => names.find((n) => n.id === id)?.name ?? "Servicio eliminado").join(" + ") }));
}
export async function setWaitlistStatus(db: Db, actor: Actor, id: string, status: typeof waitlist.$inferSelect.status): Promise<void> {
  assertCan(actor, "agenda:all");
  await writeAll(db, [db.update(waitlist).set({ status }).where(eq(waitlist.id, id)), audit(db, actor, "waitlist", id, "status", { to: status })]);
}

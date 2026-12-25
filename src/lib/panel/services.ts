import "server-only";
import { and, asc, eq, notInArray } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/db/client";
import { serviceCategories, serviceExtras, servicePhases, services, staffServices } from "@/db/schema";
import { type Actor, assertCan } from "@/lib/auth/permissions";
import { audit, PanelError, writeAll } from "./core";

const minutes = z.number().int().min(1).max(600);
export const serviceSchema = z.object({
  categoryId: z.string().min(1, "Elige una categoría."),
  name: z.string().trim().min(2, "Escribe el nombre.").max(80),
  description: z.string().trim().max(300),
  priceCents: z.number("Escribe un precio.").int().min(0).max(1_000_000),
  priceType: z.enum(["fixed", "from"]),
  cleanupMin: z.number().int().min(0).max(120),
  releaseDuringWait: z.boolean(), allergyNotice: z.boolean(), active: z.boolean(), provisional: z.boolean(),
  phases: z.array(z.object({ kind: z.enum(["active", "wait"]), durationMin: minutes })).min(1, "Añade al menos una fase.").max(9)
    .refine((phases) => phases[0]?.kind === "active", "La primera fase debe ser de trabajo."),
  extras: z.array(z.object({
    id: z.string().max(80).nullable(), name: z.string().trim().min(1, "Escribe el nombre del suplemento.").max(60),
    priceCents: z.number().int().min(0).max(1_000_000), extraMin: z.number().int().min(0).max(300),
  })).max(10),
  staffIds: z.array(z.string().max(64)).max(50),
});
export type ServiceInput = z.output<typeof serviceSchema>;

export async function listServices(db: Db, actor: Actor) {
  assertCan(actor, "services:manage");
  const [categories, rows, phases] = await db.batch([
    db.select().from(serviceCategories).orderBy(asc(serviceCategories.sortOrder), asc(serviceCategories.id)),
    db.select().from(services).orderBy(asc(services.sortOrder), asc(services.id)),
    db.select().from(servicePhases),
  ]);
  return categories.map((category) => ({
    ...category,
    services: rows.filter((s) => s.categoryId === category.id).map((s) => ({
      ...s, durationMin: phases.filter((p) => p.serviceId === s.id).reduce((sum, p) => sum + p.durationMin, 0),
    })),
  }));
}

export async function getService(db: Db, actor: Actor, id: string) {
  assertCan(actor, "services:manage");
  const service = await db.query.services.findFirst({ where: eq(services.id, id) });
  if (!service) return null;
  const [phases, extras, team] = await db.batch([
    db.select().from(servicePhases).where(eq(servicePhases.serviceId, id)).orderBy(asc(servicePhases.position)),
    db.select().from(serviceExtras).where(eq(serviceExtras.serviceId, id)),
    db.select().from(staffServices).where(eq(staffServices.serviceId, id)),
  ]);
  return { ...service, phases, extras, staffIds: team.map((t) => t.staffId) };
}

/** Booked appointments keep the price and duration they were booked with. */
export async function saveService(db: Db, actor: Actor, id: string | null, input: ServiceInput): Promise<string> {
  assertCan(actor, "services:manage");
  const { phases, extras, staffIds, ...fields } = input;
  const serviceId = id ?? crypto.randomUUID();
  if (id && !(await db.query.services.findFirst({ where: eq(services.id, id) }))) throw new PanelError("Este servicio ya no existe.");
  const known = id ? (await db.select({ id: serviceExtras.id }).from(serviceExtras).where(eq(serviceExtras.serviceId, id))).map((e) => e.id) : [];
  const kept = extras.flatMap((e) => (e.id && known.includes(e.id) ? [e.id] : []));
  await writeAll(db, [
    id
      ? db.update(services).set(fields).where(eq(services.id, id))
      : db.insert(services).values({ ...fields, id: serviceId, sortOrder: await db.$count(services) }),
    db.delete(servicePhases).where(eq(servicePhases.serviceId, serviceId)),
    ...phases.map((phase, position) => db.insert(servicePhases).values({ ...phase, serviceId, position })),
    db.delete(serviceExtras).where(and(eq(serviceExtras.serviceId, serviceId), notInArray(serviceExtras.id, kept))),
    ...extras.map(({ id: extraId, ...extra }) => extraId && kept.includes(extraId)
      ? db.update(serviceExtras).set(extra).where(eq(serviceExtras.id, extraId))
      : db.insert(serviceExtras).values({ ...extra, serviceId })),
    db.delete(staffServices).where(eq(staffServices.serviceId, serviceId)),
    ...[...new Set(staffIds)].map((staffId) => db.insert(staffServices).values({ staffId, serviceId })),
    audit(db, actor, "service", serviceId, id ? "edit" : "create"),
  ]);
  return serviceId;
}

type Sortable = { id: string; sortOrder: number };
/** Swaps an item with its neighbour and renumbers the list. */
function moved<T extends Sortable>(list: T[], id: string, step: -1 | 1): T[] {
  const from = list.findIndex((item) => item.id === id);
  const to = from + step;
  if (from < 0 || to < 0 || to >= list.length) return list;
  const next = [...list];
  [next[from], next[to]] = [next[to]!, next[from]!];
  return next;
}

export async function moveService(db: Db, actor: Actor, id: string, step: -1 | 1): Promise<void> {
  const categories = await listServices(db, actor);
  const ordered = categories.flatMap((c) => moved(c.services, id, step));
  await writeAll(db, ordered.flatMap((s, i) => s.sortOrder === i ? [] : [db.update(services).set({ sortOrder: i }).where(eq(services.id, s.id))]));
}
export async function moveCategory(db: Db, actor: Actor, id: string, step: -1 | 1): Promise<void> {
  const ordered = moved(await listServices(db, actor), id, step);
  await writeAll(db, ordered.flatMap((c, i) => c.sortOrder === i ? [] : [db.update(serviceCategories).set({ sortOrder: i }).where(eq(serviceCategories.id, c.id))]));
}
export async function saveCategory(db: Db, actor: Actor, id: string | null, name: string): Promise<void> {
  assertCan(actor, "services:manage");
  const clean = name.trim();
  if (!clean || clean.length > 60) throw new PanelError("Escribe el nombre de la categoría (máximo 60 caracteres).");
  if (id) await db.update(serviceCategories).set({ name: clean }).where(eq(serviceCategories.id, id));
  else await db.insert(serviceCategories).values({ name: clean, sortOrder: await db.$count(serviceCategories) });
}
export async function deleteCategory(db: Db, actor: Actor, id: string): Promise<void> {
  assertCan(actor, "services:manage");
  if (await db.$count(services, eq(services.categoryId, id))) throw new PanelError("Mueve antes sus servicios a otra categoría.");
  await db.delete(serviceCategories).where(eq(serviceCategories.id, id));
}

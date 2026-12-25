import "server-only";
import { desc, eq } from "drizzle-orm";
import type { Db } from "@/db/client";
import { customers, eventRequests } from "@/db/schema";
import { type Actor, assertCan } from "@/lib/auth/permissions";
import { audit, writeAll } from "./core";

export type EventStatus = typeof eventRequests.$inferSelect.status;

export async function listEvents(db: Db, actor: Actor, { onlyNew = false } = {}) {
  assertCan(actor, "agenda:all");
  const rows = await db.select({ event: eventRequests, customerName: customers.name, phone: customers.phone, email: customers.email }).from(eventRequests)
    .innerJoin(customers, eq(customers.id, eventRequests.customerId))
    .where(onlyNew ? eq(eventRequests.status, "new") : undefined).orderBy(desc(eventRequests.createdAt)).limit(200);
  return rows.map(({ event, ...row }) => ({ ...event, ...row }));
}
export async function setEventStatus(db: Db, actor: Actor, id: string, status: EventStatus): Promise<void> {
  assertCan(actor, "agenda:all");
  await writeAll(db, [db.update(eventRequests).set({ status }).where(eq(eventRequests.id, id)), audit(db, actor, "event", id, "status", { to: status })]);
}

import "server-only";
import type { BatchItem } from "drizzle-orm/batch";
import type { Db } from "@/db/client";
import { auditLog, eventRequests } from "@/db/schema";
import { queueEventNotice } from "@/lib/email/queue";
import type { EventDetails } from "@/lib/events";
import type { Contact } from "./contact";
import { customerWrites } from "./public";

/** Saves a wedding or event request and tells the salon. It takes no time in the agenda. */
export async function requestEvent(db: Db, event: EventDetails, contact: Contact, now = Date.now()): Promise<string> {
  const { customerId, writes } = await customerWrites(db, contact, now);
  const id = crypto.randomUUID();
  const statements = [
    ...writes(),
    db.insert(eventRequests).values({ id, customerId, kind: event.kind, eventDate: event.date, place: event.place, people: event.people, message: contact.notes }),
    db.insert(auditLog).values({ actor: "customer", entity: "event", entityId: id, action: "create", changes: {} }),
    queueEventNotice(db, id),
  ];
  await db.batch(statements as [BatchItem<"sqlite">, ...BatchItem<"sqlite">[]]);
  return id;
}

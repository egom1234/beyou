import "server-only";
import { and, asc, eq, gt, inArray } from "drizzle-orm";
import type { Db } from "@/db/client";
import { appointments, scheduleExceptions, settings, staff, staffAbsences } from "@/db/schema";
import { type Actor, assertCan } from "@/lib/auth/permissions";
import { queueEmail } from "@/lib/email/queue";
import { getSettings } from "@/lib/settings";
import { liveBetween } from "./agenda";
import { audit, PanelError, type Statement, writeAll } from "./core";

export async function setPaused(db: Db, actor: Actor, paused: boolean): Promise<void> {
  assertCan(actor, "closures:manage");
  const value = { ...(await getSettings(db, "booking")), paused };
  await writeAll(db, [
    db.insert(settings).values({ key: "booking", value }).onConflictDoUpdate({ target: settings.key, set: { value, updatedAt: new Date() } }),
    audit(db, actor, "settings", "booking", paused ? "pause" : "resume"),
  ]);
}

export type Closure = {
  /** "absence" is a holiday or leave of one stylist. */
  kind: "closed" | "absence"; staffId: string | null; start: number; end: number; reason: string;
};
export type Decision = "keep" | "cancel";
export type Affected = { id: string; startAt: number; customerName: string; phone: string | null; staffName: string };
export type ClosureResult = { saved: boolean; affected: Affected[] };

async function affectedBy(db: Db, closure: Closure): Promise<Affected[]> {
  const rows = await liveBetween(db, new Date(closure.start), new Date(closure.end), closure.staffId);
  return rows.map((r) => ({ ...r, startAt: r.startAt.getTime() }));
}

/**
 * Closes a period. Nothing is saved until every affected appointment has an explicit
 * decision, and only the ones marked "cancel" are cancelled.
 */
export async function closePeriod(db: Db, actor: Actor, closure: Closure, decisions: Record<string, Decision>): Promise<ClosureResult> {
  assertCan(actor, closure.kind === "absence" ? "team:manage" : "closures:manage");
  if (closure.start >= closure.end) throw new PanelError("El final debe ser posterior al inicio.");
  if (closure.kind === "absence" && !closure.staffId) throw new PanelError("Elige un profesional.");
  const affected = await affectedBy(db, closure);
  if (affected.some((a) => !decisions[a.id])) return { saved: false, affected };

  const id = crypto.randomUUID();
  const range = { id, startAt: new Date(closure.start), endAt: new Date(closure.end), reason: closure.reason };
  const cancelled = affected.filter((a) => decisions[a.id] === "cancel");
  const writes: Statement[] = [
    closure.kind === "absence"
      ? db.insert(staffAbsences).values({ ...range, staffId: closure.staffId! })
      : db.insert(scheduleExceptions).values({ ...range, kind: "closed", staffId: closure.staffId }),
    audit(db, actor, "closure", id, closure.kind, { start: closure.start, end: closure.end, staffId: closure.staffId }),
    ...cancelled.flatMap((a) => [
      db.update(appointments).set({ status: "cancelled", cancelledAt: new Date(), cancelledBy: "salon" })
        .where(and(eq(appointments.id, a.id), inArray(appointments.status, ["pending", "confirmed", "in_progress"]))),
      audit(db, actor, "appointment", a.id, "status", { to: "cancelled", closureId: id }),
      queueEmail(db, a.id, "cancelled"),
    ]),
  ];
  await writeAll(db, writes);
  // Someone may have booked between the check and the closure: report it, never cancel it.
  return { saved: true, affected: (await affectedBy(db, closure)).filter((a) => !decisions[a.id]) };
}

export async function openPeriod(db: Db, actor: Actor, input: { staffId: string | null; start: number; end: number; reason: string }): Promise<void> {
  assertCan(actor, "closures:manage");
  if (input.start >= input.end) throw new PanelError("El final debe ser posterior al inicio.");
  const id = crypto.randomUUID();
  await writeAll(db, [
    db.insert(scheduleExceptions).values({ id, kind: "open", staffId: input.staffId, startAt: new Date(input.start), endAt: new Date(input.end), reason: input.reason }),
    audit(db, actor, "closure", id, "open", { start: input.start, end: input.end, staffId: input.staffId }),
  ]);
}

export async function removeException(db: Db, actor: Actor, id: string): Promise<void> {
  assertCan(actor, "closures:manage");
  await writeAll(db, [db.delete(scheduleExceptions).where(eq(scheduleExceptions.id, id)), audit(db, actor, "closure", id, "delete")]);
}
export async function removeAbsence(db: Db, actor: Actor, id: string): Promise<void> {
  assertCan(actor, "team:manage");
  await writeAll(db, [db.delete(staffAbsences).where(eq(staffAbsences.id, id)), audit(db, actor, "closure", id, "delete")]);
}

export async function listExceptions(db: Db, actor: Actor) {
  assertCan(actor, "closures:manage");
  return db.select({
    id: scheduleExceptions.id, kind: scheduleExceptions.kind, startAt: scheduleExceptions.startAt, endAt: scheduleExceptions.endAt,
    reason: scheduleExceptions.reason, staffName: staff.name,
  }).from(scheduleExceptions).leftJoin(staff, eq(staff.id, scheduleExceptions.staffId))
    .where(gt(scheduleExceptions.endAt, new Date())).orderBy(asc(scheduleExceptions.startAt));
}

"use server";

import { z } from "zod";
import { type Db, getDb } from "@/db/client";
import { APPOINTMENT_STATUSES, EVENT_STATUSES } from "@/db/schema";
import { requirePermission } from "@/lib/auth/actor";
import type { Actor } from "@/lib/auth/permissions";
import { dateSchema, selectionSchema } from "@/lib/booking/contact";
import { BookingError } from "@/lib/booking/errors";
import { loadPlan } from "@/lib/booking/load";
import { localToUtc } from "@/lib/booking/time";
import { findWeek, type Week } from "@/lib/booking/week";
import { checkbox, eurosSchema, fields, instantSchema, jsonField, panelAction, timeSchema } from "@/lib/panel/action";
import * as agenda from "@/lib/panel/agenda";
import { type Affected, closePeriod, openPeriod, removeAbsence, removeException, setPaused } from "@/lib/panel/closures";
import { customerSchema, searchCustomers } from "@/lib/panel/customers";
import { type EventStatus, setEventStatus } from "@/lib/panel/events";
import type { ActionResult } from "@/lib/panel/result";
import { setWaitlistStatus } from "@/lib/panel/settings";
import type { Status } from "@/lib/panel/status";
import { getSettings } from "@/lib/settings";

/** "outside" carries the reason the person must accept before saving. */
export type AgendaResult = ActionResult | { ok: false; error: string; outside: true };

type SaveStep = (db: Db, actor: Actor) => Promise<{ result: agenda.SaveResult; message: string; redirect?: boolean }>;
async function agendaAction(run: SaveStep): Promise<AgendaResult> {
  let outside: string | null = null;
  const result = await panelAction(async (db, actor) => {
    const { result: saved, message, redirect } = await run(db, actor);
    if (!saved.saved) {
      outside = saved.reason;
      return;
    }
    return { message, ...(redirect ? { redirect: `/admin/reservas/${saved.id}` } : {}) };
  });
  return outside === null ? result : { ok: false, error: outside, outside: true };
}

const newSchema = z.object({
  customerId: z.string().max(64).optional(), name: z.string().optional(), phone: z.string().optional(), email: z.string().optional(),
  selection: jsonField(selectionSchema), staffId: z.string().min(1, "Elige profesional."), date: dateSchema, time: timeSchema,
  notes: z.string().trim().max(1000), override: checkbox, notify: checkbox,
});
export async function createAppointment(form: FormData): Promise<AgendaResult> {
  return agendaAction(async (db, actor) => {
    const v = newSchema.parse(fields(form));
    const customer = v.customerId
      ? { id: v.customerId }
      : { create: customerSchema.parse({ name: v.name ?? "", phone: v.phone ?? "", email: v.email ?? "" }) };
    const result = await agenda.createAppointment(db, actor, {
      customer, selection: v.selection, staffId: v.staffId, start: localToUtc(v.date, v.time), notes: v.notes, override: v.override, notify: v.notify,
    });
    return { result, message: "Cita creada.", redirect: true };
  });
}

const editSchema = z.object({
  staffId: z.string().min(1), date: dateSchema, time: timeSchema, price: eurosSchema, notes: z.string().trim().max(1000),
  selection: jsonField(selectionSchema.nullable()), override: checkbox, notify: checkbox,
});
export async function editAppointment(id: string, form: FormData): Promise<AgendaResult> {
  return agendaAction(async (db, actor) => {
    const v = editSchema.parse(fields(form));
    const result = await agenda.editAppointment(db, actor, id, {
      staffId: v.staffId, start: localToUtc(v.date, v.time), internalNotes: v.notes, override: v.override, notify: v.notify,
      // New services bring their own price; otherwise the price typed is the agreed one.
      ...(v.selection ? { selection: v.selection } : { priceCents: v.price }),
    });
    return { result, message: "Cita guardada." };
  });
}

const moveSchema = z.object({ date: dateSchema, minutes: z.number().int().min(0).max(1439), staffId: z.string().max(64).nullable(), override: z.boolean(), notify: z.boolean() });
export async function moveAppointment(id: string, target: z.input<typeof moveSchema>): Promise<AgendaResult> {
  return agendaAction(async (db, actor) => {
    const v = moveSchema.parse(target);
    const result = await agenda.editAppointment(db, actor, id, {
      start: localToUtc(v.date, v.minutes), ...(v.staffId ? { staffId: v.staffId } : {}), override: v.override, notify: v.notify,
    });
    return { result, message: "Cita movida." };
  });
}

export async function changeStatus(id: string, status: Status): Promise<ActionResult> {
  return panelAction(async (db, actor) => agenda.setStatus(db, actor, id, z.enum(APPOINTMENT_STATUSES).parse(status)));
}

export async function findCustomers(search: string) {
  const actor = await requirePermission("customers:manage");
  return (await searchCustomers(await getDb(), actor, String(search).slice(0, 80), 8)).rows;
}

/** Free times for a call or a walk-in: the public limits on notice and pause do not apply. */
export async function panelWeek(selection: unknown, staffId: string, from: string | null): Promise<Week | null> {
  await requirePermission("agenda:all");
  const parsed = z.object({ selection: selectionSchema, staffId: z.string(), from: dateSchema.nullable() }).safeParse({ selection, staffId, from });
  if (!parsed.success) return null;
  const db = await getDb();
  try {
    const [plan, rules] = await Promise.all([loadPlan(db, parsed.data.selection), getSettings(db, "booking")]);
    return await findWeek(db, plan, { ...rules, paused: false, minNoticeMin: 0 }, parsed.data);
  } catch (error) {
    if (error instanceof BookingError) return null;
    throw error;
  }
}

export async function togglePause(paused: boolean): Promise<ActionResult> {
  return panelAction((db, actor) => setPaused(db, actor, paused === true));
}

const closureSchema = z.object({
  kind: z.enum(["closed", "absence"]), staffId: z.string().max(64).transform((v) => v || null),
  start: instantSchema, end: instantSchema, reason: z.string().trim().max(200),
  decisions: z.record(z.string(), z.enum(["keep", "cancel"])),
});
export type ClosureActionResult = ActionResult & { affected?: Affected[]; undecided?: boolean };
export async function saveClosure(input: z.input<typeof closureSchema>): Promise<ClosureActionResult> {
  let extra: { affected?: Affected[]; undecided?: boolean } = {};
  const result = await panelAction(async (db, actor) => {
    const { decisions, ...closure } = closureSchema.parse(input);
    const { saved, affected } = await closePeriod(db, actor, closure, decisions);
    extra = { affected, undecided: !saved };
    return { message: "Cierre guardado." };
  });
  return { ...result, ...extra };
}

const openingSchema = z.object({ staffId: z.string().max(64).transform((v) => v || null), date: dateSchema, from: timeSchema, to: timeSchema, reason: z.string().trim().max(200) });
export async function saveOpening(form: FormData): Promise<ActionResult> {
  return panelAction(async (db, actor) => {
    const v = openingSchema.parse(fields(form));
    await openPeriod(db, actor, { staffId: v.staffId, start: localToUtc(v.date, v.from), end: localToUtc(v.date, v.to), reason: v.reason });
    return { message: "Apertura guardada." };
  });
}
export async function deleteException(id: string): Promise<ActionResult> {
  return panelAction((db, actor) => removeException(db, actor, id));
}
export async function deleteAbsence(id: string): Promise<ActionResult> {
  return panelAction((db, actor) => removeAbsence(db, actor, id));
}
export async function changeWaitlist(id: string, status: "waiting" | "contacted" | "booked" | "closed"): Promise<ActionResult> {
  return panelAction((db, actor) => setWaitlistStatus(db, actor, id, z.enum(["waiting", "contacted", "booked", "closed"]).parse(status)));
}
export async function changeEvent(id: string, status: EventStatus): Promise<ActionResult> {
  return panelAction((db, actor) => setEventStatus(db, actor, id, z.enum(EVENT_STATUSES).parse(status)));
}

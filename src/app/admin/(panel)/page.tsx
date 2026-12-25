import Link from "next/link";
import { ActionButton } from "@/components/panel/action-form";
import { AppointmentList } from "@/components/panel/appointment-list";
import { Card, Empty, PageTitle } from "@/components/panel/ui";
import { Button } from "@/components/ui/button";
import { getDb } from "@/db/client";
import { requireActor } from "@/lib/auth/actor";
import { can } from "@/lib/auth/permissions";
import { workingRanges } from "@/lib/booking/availability";
import { formatDay, formatDuration, formatPrice, formatTime } from "@/lib/booking/format";
import { loadAvailability } from "@/lib/booking/load";
import { subtract } from "@/lib/booking/ranges";
import { localDate, localToUtc, MINUTE } from "@/lib/booking/time";
import { listAppointments } from "@/lib/panel/agenda";
import { listEvents } from "@/lib/panel/events";
import { getSettings } from "@/lib/settings";
import { togglePause } from "./agenda-actions";

export default async function DashboardPage() {
  const actor = await requireActor();
  const db = await getDb();
  const now = new Date().getTime();
  const today = localDate(now);
  const [from, to] = [localToUtc(today, 0), localToUtc(today, 1440)];
  const [entries, pending, next, availability, rules, events] = await Promise.all([
    listAppointments(db, actor, { from, to, hideCancelled: true }),
    listAppointments(db, actor, { from: now, status: "pending", limit: 20 }),
    listAppointments(db, actor, { from: to, hideCancelled: true, limit: 5 }),
    loadAvailability(db, null, today, today),
    getSettings(db, "booking"),
    can(actor.role, "agenda:all") ? listEvents(db, actor, { onlyNew: true }) : [],
  ]);
  const income = entries.filter((a) => a.status !== "no_show").reduce((sum, a) => sum + a.priceCents, 0);
  const free = availability.staff.filter((s) => can(actor.role, "agenda:all") || s.id === actor.staffId).map((s) => ({
    id: s.id, gaps: subtract(workingRanges(availability, s, today).map((r) => ({ start: Math.max(r.start, now), end: r.end })).filter((r) => r.start < r.end), s.busy)
      .filter((r) => r.end - r.start >= 15 * MINUTE),
  }));
  const names = new Map((await db.query.staff.findMany()).map((s) => [s.id, s.name]));

  return (
    <>
      <PageTitle action={can(actor.role, "agenda:all") && <Button asChild size="touch" className="h-11 px-5"><Link href="/admin/reservas/nueva">Nueva cita</Link></Button>}>
        Hola, {actor.name}
      </PageTitle>
      {rules.paused && (
        <div role="status" className="mb-6 flex flex-wrap items-center justify-between gap-3 border-l-4 border-destructive bg-card p-4">
          <p>Las reservas online están en pausa.</p>
          {can(actor.role, "closures:manage") && <ActionButton action={togglePause.bind(null, false)}>Reactivar</ActionButton>}
        </div>
      )}
      {events.length > 0 && (
        <div role="status" className="mb-6 flex flex-wrap items-center justify-between gap-3 border-l-4 border-accent bg-card p-4">
          <p>{events.length === 1 ? "Hay 1 petición de evento sin responder." : `Hay ${events.length} peticiones de eventos sin responder.`}</p>
          <Button asChild variant="outline" className="h-11 px-4 text-base"><Link href="/admin/eventos">Ver eventos</Link></Button>
        </div>
      )}
      <p className="mb-6 text-lg">
        <span className="inline-block first-letter:uppercase">{formatDay(today)}</span>: {entries.length === 1 ? "1 cita" : `${entries.length} citas`}, {formatPrice(income)} previstos.
      </p>
      <div className="grid items-start gap-5 xl:grid-cols-2">
        <Card title="Hoy">{entries.length ? <AppointmentList entries={entries} /> : <Empty>No hay citas hoy.</Empty>}</Card>
        <div className="grid gap-5">
          {pending.length > 0 && <Card title="Pendientes de confirmar"><AppointmentList entries={pending} showDate /></Card>}
          <Card title="Huecos libres hoy">
            {free.some((f) => f.gaps.length) ? (
              <dl className="space-y-3">
                {free.filter((f) => f.gaps.length).map((f) => (
                  <div key={f.id}>
                    <dt className="font-medium">{names.get(f.id)}</dt>
                    <dd className="text-muted-foreground">
                      {f.gaps.map((g) => `${formatTime(g.start)} a ${formatTime(g.end)} (${formatDuration(Math.round((g.end - g.start) / MINUTE))})`).join(", ")}
                    </dd>
                  </div>
                ))}
              </dl>
            ) : <Empty>No queda ningún hueco hoy.</Empty>}
          </Card>
          <Card title="Próximos días">{next.length ? <AppointmentList entries={next} showDate /> : <Empty>No hay más citas.</Empty>}</Card>
        </div>
      </div>
    </>
  );
}

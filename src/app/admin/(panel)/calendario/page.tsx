import type { Metadata } from "next";
import Link from "next/link";
import { type GridColumn, type GridEntry, TimeGrid } from "@/components/panel/time-grid";
import { Empty, PageTitle, Select } from "@/components/panel/ui";
import { Button } from "@/components/ui/button";
import { getDb } from "@/db/client";
import { requirePage } from "@/lib/auth/actor";
import { can } from "@/lib/auth/permissions";
import { workingRanges } from "@/lib/booking/availability";
import { formatDay, formatMonth, formatWeekday } from "@/lib/booking/format";
import { loadAvailability } from "@/lib/booking/load";
import { union } from "@/lib/booking/ranges";
import { addDays, localDate, localMinutes, localToUtc, weekdayOf } from "@/lib/booking/time";
import { listAppointments } from "@/lib/panel/agenda";
import { queryDate, queryText } from "@/lib/panel/query";
import { listStaff } from "@/lib/panel/team";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Calendario" };
const VIEWS = [["dia", "Día"], ["semana", "Semana"], ["mes", "Mes"]] as const;
type View = (typeof VIEWS)[number][0];

const addMonths = (date: string, months: number) => {
  const first = new Date(`${date.slice(0, 7)}-01T12:00:00Z`);
  first.setUTCMonth(first.getUTCMonth() + months);
  return first.toISOString().slice(0, 10);
};

export default async function CalendarPage({ searchParams }: PageProps<"/admin/calendario">) {
  const actor = await requirePage("agenda:own");
  const query = await searchParams;
  const view: View = VIEWS.find(([v]) => v === query.vista)?.[0] ?? "dia";
  const date = queryDate(query, "fecha");
  const db = await getDb();
  const all = can(actor.role, "agenda:all");
  const team = (await listStaff(db)).filter((s) => all || s.id === actor.staffId);
  const chosen = all ? queryText(query, "profesional") : (actor.staffId ?? "");
  const link = (next: { vista?: View; fecha?: string }) =>
    `/admin/calendario?${new URLSearchParams({ vista: view, fecha: date, ...(all && chosen ? { profesional: chosen } : {}), ...next })}`;

  const monday = addDays(date, 1 - weekdayOf(date));
  const monthStart = `${date.slice(0, 7)}-01`;
  const [from, days] = view === "dia" ? [date, 1] : view === "semana" ? [monday, 7] : [addDays(monthStart, 1 - weekdayOf(monthStart)), 42];
  const dates = Array.from({ length: days }, (_, i) => addDays(from, i));
  const last = dates.at(-1)!;
  const [entries, availability] = await Promise.all([
    listAppointments(db, actor, { from: localToUtc(from, 0), to: localToUtc(last, 1440), hideCancelled: true, ...(chosen ? { staffId: chosen } : {}) }),
    loadAvailability(db, null, from, last),
  ]);
  const step = (sign: 1 | -1) => (view === "dia" ? addDays(date, sign) : view === "semana" ? addDays(date, 7 * sign) : addMonths(date, sign));
  const title = view === "dia" ? formatDay(date) : view === "semana" ? `${formatDay(monday)} a ${formatDay(addDays(monday, 6))}` : formatMonth(date);

  let body;
  if (view === "mes") {
    const closedOn = (d: string) => availability.staff.every((s) => workingRanges(availability, s, d).length === 0);
    body = (
      <div className="grid grid-cols-7 overflow-hidden rounded border bg-card">
        {dates.slice(0, 7).map((d) => <div key={d} className="border-b py-2 text-center text-sm">{formatWeekday(d)}</div>)}
        {dates.map((d) => {
          const n = entries.filter((e) => localDate(e.startAt) === d).length;
          const outside = !d.startsWith(date.slice(0, 7));
          return (
            <Link key={d} href={link({ vista: "dia", fecha: d })}
              className={cn("min-h-16 border-t border-l p-1.5 hover:bg-secondary sm:min-h-24 sm:p-2", closedOn(d) && "bg-secondary", outside && "text-muted-foreground")}>
              <span className={cn("text-sm", d === localDate(new Date().getTime()) && "rounded bg-primary px-1.5 py-0.5 text-primary-foreground")}>{Number(d.slice(8))}</span>{" "}
              {n > 0 && <span className="mt-1 block font-medium">{n}<span className="sr-only sm:not-sr-only"> {n === 1 ? "cita" : "citas"}</span></span>}
              {closedOn(d) && n === 0 && <span className="sr-only text-sm text-muted-foreground sm:not-sr-only sm:mt-1 sm:block">Cerrado</span>}
            </Link>
          );
        })}
      </div>
    );
  } else {
    const open = (d: string, staffIds: string[]): [number, number][] => union(
      availability.staff.filter((s) => staffIds.includes(s.id)).flatMap((s) => workingRanges(availability, s, d)),
    ).map((r) => [localMinutes(r.start), localMinutes(r.end) || 1440]);
    const columns: GridColumn[] = view === "dia"
      ? team.filter((s) => (chosen ? s.id === chosen : s.active || entries.some((e) => e.staffId === s.id)))
        .map((s) => ({ key: s.id, title: s.name, href: null, date, staffId: s.id, open: open(date, [s.id]) }))
      : dates.map((d) => ({
        key: d, title: `${formatWeekday(d)} ${Number(d.slice(8))}`, href: link({ vista: "dia", fecha: d }), date: d,
        staffId: chosen || null, open: open(d, chosen ? [chosen] : team.map((s) => s.id)),
      }));
    const grid: GridEntry[] = entries.map((e) => {
      const startMin = localMinutes(e.startAt);
      const relative = (instant: number) => startMin + (instant - e.startAt) / 60_000;
      const busy = e.busy.map(([a, b]): [number, number] => [relative(a), relative(b)]);
      return {
        id: e.id, columnKey: view === "dia" ? e.staffId : localDate(e.startAt), startMin, busy,
        endMin: Math.max(relative(e.endAt), ...busy.map(([, b]) => b)), // shows the cleanup too
        customer: e.customerName, services: e.services, staffName: e.staffName, color: e.staffColor, status: e.status,
      };
    });
    const edges = [...columns.flatMap((c) => c.open.flat()), ...grid.flatMap((e) => [e.startMin, e.endMin])];
    const dayStart = Math.floor(Math.min(540, ...edges) / 60) * 60;
    const dayEnd = Math.min(1440, Math.ceil(Math.max(1200, ...edges) / 60) * 60);
    body = columns.length
      ? <TimeGrid key={link({})} columns={columns} entries={grid} dayStart={dayStart} dayEnd={dayEnd} canCreate={all} />
      : <Empty>Tu usuario no está enlazado con ningún profesional. Pide a administración que lo haga en Ajustes, Usuarios.</Empty>;
  }

  return (
    <>
      <PageTitle action={all && <Button asChild size="touch" className="h-11 px-5"><Link href={`/admin/reservas/nueva?fecha=${date}`}>Nueva cita</Link></Button>}>Calendario</PageTitle>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <nav aria-label="Vista" className="flex rounded border bg-card">
          {VIEWS.map(([value, label]) => (
            <Link key={value} href={link({ vista: value })} aria-current={value === view ? "true" : undefined} className="px-4 py-2.5 aria-[current]:bg-primary aria-[current]:text-primary-foreground">{label}</Link>
          ))}
        </nav>
        <div className="flex gap-2">
          <Button asChild variant="outline" className="h-11 px-4 text-base"><Link href={link({ fecha: step(-1) })}>Anterior</Link></Button>
          <Button asChild variant="outline" className="h-11 px-4 text-base"><Link href={link({ fecha: localDate(new Date().getTime()) })}>Hoy</Link></Button>
          <Button asChild variant="outline" className="h-11 px-4 text-base"><Link href={link({ fecha: step(1) })}>Siguiente</Link></Button>
        </div>
        {all && (
          <form className="flex gap-2">
            <input type="hidden" name="vista" value={view} /><input type="hidden" name="fecha" value={date} />
            <Select name="profesional" defaultValue={chosen} aria-label="Profesional" className="w-auto">
              <option value="">Todo el equipo</option>
              {team.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </Select>
            <Button variant="outline" className="h-11 px-4 text-base">Ver</Button>
          </form>
        )}
      </div>
      <h2 className="mb-3 text-2xl first-letter:uppercase">{title}</h2>
      {body}
      {view !== "mes" && <p className="mt-3 text-sm text-muted-foreground">Arrastra una cita para moverla. En el móvil, mantenla pulsada un momento antes. También puedes abrirla y cambiar la hora.</p>}
    </>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { AppointmentList } from "@/components/panel/appointment-list";
import { Pagination } from "@/components/panel/pagination";
import { Card, Empty, Field, PageTitle, Select, TextInput } from "@/components/panel/ui";
import { Button } from "@/components/ui/button";
import { getDb } from "@/db/client";
import { APPOINTMENT_STATUSES } from "@/db/schema";
import { requirePage } from "@/lib/auth/actor";
import { can } from "@/lib/auth/permissions";
import { localDate, localToUtc } from "@/lib/booking/time";
import { countAppointments, listAppointments } from "@/lib/panel/agenda";
import { queryDate, queryPage, queryText } from "@/lib/panel/query";
import { STATUS_NAMES } from "@/lib/panel/status";
import { listStaff } from "@/lib/panel/team";

export const metadata: Metadata = { title: "Reservas" };
const PAGE = 30;

export default async function AppointmentsPage({ searchParams }: PageProps<"/admin/reservas">) {
  const actor = await requirePage("agenda:own");
  const query = await searchParams;
  const db = await getDb();
  const all = can(actor.role, "agenda:all");
  const q = queryText(query, "q").trim(), staffId = queryText(query, "profesional");
  const status = APPOINTMENT_STATUSES.find((s) => s === query.estado);
  // With no filters it shows what is coming; a search looks through everything.
  const from = queryDate(query, "desde", q || query.desde === "" ? "" : localDate(new Date().getTime())), to = queryDate(query, "hasta", "");
  const page = queryPage(query);
  const filter = {
    ...(q ? { search: q } : {}), ...(staffId ? { staffId } : {}), ...(status ? { status } : {}),
    ...(from ? { from: localToUtc(from, 0) } : {}), ...(to ? { to: localToUtc(to, 1440) } : {}), newestFirst: from === "",
  };
  const [entries, total, team] = await Promise.all([
    listAppointments(db, actor, { ...filter, limit: PAGE, offset: (page - 1) * PAGE }), countAppointments(db, actor, filter), listStaff(db),
  ]);
  return (
    <>
      <PageTitle action={all && <Button asChild size="touch" className="h-11 px-5"><Link href="/admin/reservas/nueva">Nueva cita</Link></Button>}>Reservas</PageTitle>
      <form className="mb-5 grid items-end gap-3 sm:grid-cols-2 xl:grid-cols-6">
        <Field label="Buscar" className="xl:col-span-2"><TextInput type="search" name="q" defaultValue={q} placeholder="Nombre o teléfono" /></Field>
        <Field label="Desde"><TextInput type="date" name="desde" defaultValue={from} /></Field>
        <Field label="Hasta"><TextInput type="date" name="hasta" defaultValue={to} /></Field>
        <Field label="Estado">
          <Select name="estado" defaultValue={status ?? ""}><option value="">Todos</option>{APPOINTMENT_STATUSES.map((s) => <option key={s} value={s}>{STATUS_NAMES[s]}</option>)}</Select>
        </Field>
        {all && (
          <Field label="Profesional">
            <Select name="profesional" defaultValue={staffId}><option value="">Todo el equipo</option>{team.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select>
          </Field>
        )}
        <Button size="touch" variant="outline" className="h-11 px-5">Filtrar</Button>
      </form>
      <Card>
        <p className="text-sm text-muted-foreground">{total === 1 ? "1 cita" : `${total} citas`}</p>
        {entries.length ? <AppointmentList entries={entries} showDate /> : <Empty>Ninguna cita coincide. Borra la fecha «Desde» para ver también las pasadas.</Empty>}
        <Pagination path="/admin/reservas" page={page} pages={Math.ceil(total / PAGE)}
          query={{ q, desde: from, hasta: to, estado: status ?? "", profesional: staffId }} />
      </Card>
    </>
  );
}

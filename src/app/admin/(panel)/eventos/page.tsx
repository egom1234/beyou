import type { Metadata } from "next";
import Link from "next/link";
import { ActionButton } from "@/components/panel/action-form";
import { Card, Empty, PageTitle } from "@/components/panel/ui";
import { getDb } from "@/db/client";
import { requirePage } from "@/lib/auth/actor";
import { formatFullDay, formatLongDate, formatPhone } from "@/lib/booking/format";
import { EVENT_NAMES } from "@/lib/events";
import { listEvents } from "@/lib/panel/events";
import { changeEvent } from "../agenda-actions";

export const metadata: Metadata = { title: "Eventos" };
const STATUS = { new: "sin responder", contacted: "contactado", booked: "aceptado", closed: "cerrado" };

export default async function EventsPage() {
  const actor = await requirePage("agenda:all");
  const rows = await listEvents(await getDb(), actor);
  const open = rows.filter((r) => r.status === "new" || r.status === "contacted");
  const done = rows.filter((r) => !open.includes(r));
  const link = "py-2 underline underline-offset-4";
  const summary = (r: (typeof rows)[number]) => `${EVENT_NAMES[r.kind]}, ${r.eventDate ? formatFullDay(r.eventDate) : "fecha por decidir"}`;
  return (
    <>
      <PageTitle>Eventos</PageTitle>
      <p className="mb-5">Peticiones de bodas, ceremonias, comuniones y otros eventos. No ocupan hueco en la agenda: cuando lo acordéis, crea la cita.</p>
      <Card>
        {open.length ? (
          <ul className="divide-y">
            {open.map((r) => (
              <li key={r.id} className="py-4">
                <p className="font-medium">{summary(r)} ({STATUS[r.status]})</p>
                <p><Link className="underline underline-offset-4" href={`/admin/clientes/${r.customerId}`}>{r.customerName}</Link>{r.people && `, ${r.people === 1 ? "1 persona" : `${r.people} personas`}`}{r.place && `, en ${r.place}`}</p>
                {r.message && <p className="mt-1 break-words whitespace-pre-wrap">{r.message}</p>}
                <p className="mt-1 text-sm text-muted-foreground">Recibida el {formatLongDate(r.createdAt.getTime())}</p>
                <div className="mt-3 flex flex-wrap items-center gap-3">
                  {r.phone && <a className={link} href={`tel:${r.phone}`}>{formatPhone(r.phone)}</a>}
                  {r.email && <a className={`${link} break-all`} href={`mailto:${r.email}`}>{r.email}</a>}
                  <Link className={link} href={`/admin/reservas/nueva?cliente=${r.customerId}${r.eventDate ? `&fecha=${r.eventDate}` : ""}`}>Crear cita</Link>
                  {r.status === "new" && <ActionButton action={changeEvent.bind(null, r.id, "contacted")}>Ya he contactado</ActionButton>}
                  <ActionButton action={changeEvent.bind(null, r.id, "booked")}>Aceptado</ActionButton>
                  <ActionButton action={changeEvent.bind(null, r.id, "closed")}>Cerrar petición</ActionButton>
                </div>
              </li>
            ))}
          </ul>
        ) : <Empty>No hay peticiones pendientes.</Empty>}
      </Card>
      {done.length > 0 && (
        <details className="mt-5">
          <summary className="cursor-pointer py-3 underline underline-offset-4">Peticiones terminadas ({done.length})</summary>
          <ul className="divide-y rounded border bg-card px-4">
            {done.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <p>{summary(r)}, <Link className="underline underline-offset-4" href={`/admin/clientes/${r.customerId}`}>{r.customerName}</Link>: {STATUS[r.status]}</p>
                <ActionButton action={changeEvent.bind(null, r.id, "contacted")}>Reabrir</ActionButton>
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
}

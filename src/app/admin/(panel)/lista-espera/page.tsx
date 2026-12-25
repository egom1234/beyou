import type { Metadata } from "next";
import Link from "next/link";
import { ActionButton } from "@/components/panel/action-form";
import { Card, Empty, PageTitle } from "@/components/panel/ui";
import { getDb } from "@/db/client";
import { requirePage } from "@/lib/auth/actor";
import { formatDay } from "@/lib/booking/format";
import { listWaitlist } from "@/lib/panel/settings";
import { changeWaitlist } from "../agenda-actions";

export const metadata: Metadata = { title: "Lista de espera" };
const NAMES = { waiting: "Esperando", contacted: "Avisado", booked: "Con cita", closed: "Cerrado" };

export default async function WaitlistPage() {
  const actor = await requirePage("agenda:all");
  const rows = await listWaitlist(await getDb(), actor);
  const open = rows.filter((r) => r.status === "waiting" || r.status === "contacted");
  const done = rows.filter((r) => !open.includes(r));
  return (
    <>
      <PageTitle>Lista de espera</PageTitle>
      <Card>
        {open.length ? (
          <ul className="divide-y">
            {open.map((r) => (
              <li key={r.id} className="py-4">
                <p className="font-medium">{r.customerName} ({NAMES[r.status].toLowerCase()})</p>
                <p>{r.services}, {r.staffName ? `con ${r.staffName}` : "sin preferencia de profesional"}. Entre el {formatDay(r.fromDate)} y el {formatDay(r.toDate)}.</p>
                {r.notes && <p className="text-muted-foreground">{r.notes}</p>}
                <div className="mt-3 flex flex-wrap items-center gap-3">
                  {r.phone && <a className="py-2 underline underline-offset-4" href={`tel:${r.phone}`}>{r.phone}</a>}
                  <Link className="py-2 underline underline-offset-4" href={`/admin/reservas/nueva?cliente=${r.customerId}&fecha=${r.fromDate}${r.staffId ? `&profesional=${r.staffId}` : ""}`}>Crear cita</Link>
                  {r.status === "waiting" && <ActionButton action={changeWaitlist.bind(null, r.id, "contacted")}>Ya le he avisado</ActionButton>}
                  <ActionButton action={changeWaitlist.bind(null, r.id, "booked")}>Ya tiene cita</ActionButton>
                  <ActionButton action={changeWaitlist.bind(null, r.id, "closed")}>Cerrar petición</ActionButton>
                </div>
              </li>
            ))}
          </ul>
        ) : <Empty>Nadie está esperando.</Empty>}
      </Card>
      {done.length > 0 && (
        <details className="mt-5">
          <summary className="cursor-pointer py-3 underline underline-offset-4">Peticiones terminadas ({done.length})</summary>
          <ul className="divide-y rounded border bg-card px-4">{done.map((r) => <li key={r.id} className="py-3">{r.customerName}, {r.services}: {NAMES[r.status].toLowerCase()}</li>)}</ul>
        </details>
      )}
    </>
  );
}

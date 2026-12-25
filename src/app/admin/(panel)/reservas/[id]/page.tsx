import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionButton } from "@/components/panel/action-form";
import { AppointmentForm } from "@/components/panel/appointment-form";
import { Card, PageTitle, StatusBadge } from "@/components/panel/ui";
import { getDb } from "@/db/client";
import { requirePage } from "@/lib/auth/actor";
import { can, canAccessAgenda, ForbiddenError } from "@/lib/auth/permissions";
import { loadCatalogue } from "@/lib/booking/catalogue";
import { formatDuration, formatLongDate, formatPrice, formatTime } from "@/lib/booking/format";
import { localDate, localMinutes } from "@/lib/booking/time";
import { emailsEnabled } from "@/lib/email/deliver";
import { getAppointment } from "@/lib/panel/agenda";
import { minutesToTime } from "@/lib/panel/query";
import { NEXT_STATUSES, type Status, STATUS_NAMES } from "@/lib/panel/status";
import { changeStatus } from "../../agenda-actions";

export const metadata: Metadata = { title: "Cita" };

const BUTTONS: Record<Status, string> = {
  pending: "", confirmed: "Confirmar", in_progress: "Empezar", completed: "Completar", no_show: "No se ha presentado", cancelled: "Cancelar cita",
};
const ACTIONS: Record<string, string> = { create: "Creada", reschedule: "Cambio de hora, profesional o servicios", edit: "Editada", cancel: "Cancelada", status: "Estado" };

export default async function AppointmentPage({ params }: PageProps<"/admin/reservas/[id]">) {
  const actor = await requirePage("agenda:own");
  const { id } = await params;
  const db = await getDb();
  const found = await getAppointment(db, actor, id).catch((error: unknown) => {
    if (error instanceof ForbiddenError) return null;
    throw error;
  });
  if (!found) notFound();
  const { appointment, customer, items, staffName, history } = found;
  const start = appointment.startAt.getTime();
  const [catalogue, mailed] = await Promise.all([loadCatalogue(db, { panel: true }), emailsEnabled()]);
  const correcting = appointment.status === "completed" || appointment.status === "no_show" || appointment.status === "in_progress";
  const describe = (h: (typeof history)[number]) => {
    const status = h.changes.to as Status;
    return h.action === "status" ? `${ACTIONS.status}: ${STATUS_NAMES[status] ?? status}` : (ACTIONS[h.action] ?? h.action);
  };
  return (
    <div className="max-w-3xl space-y-5">
      <PageTitle action={<StatusBadge status={appointment.status} />}>{customer.name}</PageTitle>
      <Card>
        <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2">
          <dt className="text-muted-foreground">Cuándo</dt><dd>{formatLongDate(start)}, {formatTime(start)}</dd>
          <dt className="text-muted-foreground">Servicios</dt><dd>{items.map((i) => [i.name, ...i.extras.map((e) => e.name.toLowerCase())].join(", ")).join(" + ")}</dd>
          <dt className="text-muted-foreground">Con</dt><dd>{staffName}</dd>
          <dt className="text-muted-foreground">Total</dt><dd>{formatPrice(appointment.priceCents, appointment.priceIsFrom)}, {formatDuration(appointment.durationMin)}</dd>
          {customer.phone && <><dt className="text-muted-foreground">Teléfono</dt><dd><a className="underline underline-offset-4" href={`tel:${customer.phone}`}>{customer.phone}</a> · <a className="underline underline-offset-4" href={`https://wa.me/${customer.phone.replace("+", "")}`}>WhatsApp</a></dd></>}
          {customer.email && <><dt className="text-muted-foreground">Email</dt><dd className="break-all">{customer.email}</dd></>}
          {appointment.notes && <><dt className="text-muted-foreground">Nota del cliente</dt><dd className="whitespace-pre-wrap">{appointment.notes}</dd></>}
        </dl>
        <div className="mt-5 flex flex-wrap gap-3">
          {NEXT_STATUSES[appointment.status].map((status) => (
            <ActionButton key={status} action={changeStatus.bind(null, id, status)} variant={["cancelled", "no_show"].includes(status) || correcting && status === "confirmed" ? "outline" : "default"}
              {...(status === "cancelled" ? { confirm: `La hora quedará libre y no podrás recuperar la cita. ${customer.email && mailed ? "Avisaremos al cliente por email." : "Avisa tú al cliente: no le llegará ningún email."}`, confirmLabel: "Sí, cancelar cita" } : {})}>
              {correcting && status === "confirmed" ? "Volver a confirmada" : BUTTONS[status]}
            </ActionButton>
          ))}
          {can(actor.role, "customers:manage") && !customer.anonymizedAt && <Link href={`/admin/clientes/${customer.id}`} className="self-center py-2 underline underline-offset-4">Ficha del cliente</Link>}
        </div>
      </Card>
      {appointment.status !== "cancelled" && (
        <Card title="Editar">
          <AppointmentForm
            key={`${start}-${appointment.staffId}-${appointment.priceCents}`} appointmentId={id} catalogue={catalogue}
            staff={catalogue.staff.filter((s) => canAccessAgenda(actor, s.id))}
            initial={{
              date: localDate(start), time: minutesToTime(localMinutes(start)), staffId: appointment.staffId, notes: appointment.internalNotes,
              price: (appointment.priceCents / 100).toFixed(2).replace(".", ","), customer: null,
            }}
          />
        </Card>
      )}
      <Card title="Historial de cambios">
        <ul className="space-y-2 text-sm">
          {history.map((h) => <li key={h.id}>{formatLongDate(h.at.getTime())}, {formatTime(h.at.getTime())}: {describe(h)}, por {h.actor === "customer" ? "el cliente" : (h.userName ?? "un usuario eliminado")}</li>)}
        </ul>
      </Card>
    </div>
  );
}

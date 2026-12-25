import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { getDb } from "@/db/client";
import { formatDuration, formatLongDate, formatPrice, formatTime } from "@/lib/booking/format";
import { findByToken } from "@/lib/booking/manage";
import { customerCanChange } from "@/lib/booking/policy";
import { emailsEnabled } from "@/lib/email/deliver";
import { getSettings } from "@/lib/settings";
import { cancelAppointment } from "./actions";

// The address is a secret: keep it out of search engines and of other sites' logs.
export const metadata: Metadata = { title: "Tu cita", robots: { index: false, follow: false }, referrer: "no-referrer" };

const TITLES = {
  pending: "Tu cita está pendiente", confirmed: "Tu cita está confirmada", in_progress: "Tu cita está en curso",
  completed: "Cita completada", cancelled: "Cita cancelada", no_show: "No pudimos atenderte",
};

export default async function AppointmentPage({ params, searchParams }: PageProps<"/cita/[token]">) {
  const [{ token }, query] = await Promise.all([params, searchParams]);
  const db = await getDb();
  const [mailed, found, rules, business] = await Promise.all([emailsEnabled(), findByToken(db, token), getSettings(db, "booking"), getSettings(db, "business")]);
  if (!found) notFound();
  const { appointment, items, staffName } = found;
  const start = appointment.startAt.getTime();
  const live = appointment.status === "pending" || appointment.status === "confirmed";
  const changeable = customerCanChange(appointment, rules.cancelNoticeMin, new Date().getTime());

  return (
    <div className="mx-auto w-full max-w-2xl px-5 py-12">
      <h1 className="text-4xl">{TITLES[appointment.status]}</h1>
      {appointment.status === "pending" && <p className="mt-3 text-lg">El salón la revisará y la confirmará.</p>}
      {live && query.nueva === "1" && (
        <p role="status" className="mt-6 border-l-4 border-accent bg-card p-4">
          {mailed
            ? "Reserva recibida. Te enviamos un email con el enlace a esta página para cambiar o cancelar la cita. Si no llega, mira en el correo no deseado."
            : "Reserva recibida. Guarda el enlace de esta página: lo necesitas para cambiar o cancelar la cita."}
        </p>
      )}
      <dl className="mt-8 grid grid-cols-[auto_1fr] gap-x-6 gap-y-3 rounded border bg-card p-5">
        <dt className="text-muted-foreground">Cuándo</dt>
        <dd className="text-lg">{formatLongDate(start)}, {formatTime(start)}</dd>
        <dt className="text-muted-foreground">Servicios</dt>
        <dd>{items.map((i) => [i.name, ...i.extras.map((e) => e.name.toLowerCase())].join(", ")).join(" + ")}</dd>
        <dt className="text-muted-foreground">Con</dt>
        <dd>{staffName}</dd>
        <dt className="text-muted-foreground">Total</dt>
        <dd>{formatPrice(appointment.priceCents, appointment.priceIsFrom)}, {formatDuration(appointment.durationMin)}</dd>
        <dt className="text-muted-foreground">Dónde</dt>
        <dd>{business.street}, {business.postalCode} {business.city}</dd>
      </dl>
      {live && <a href={`/cita/${token}/calendario.ics`} className="mt-4 inline-block py-2 underline underline-offset-4">Añadir a mi calendario</a>}

      {live && changeable && (
        <div className="mt-8">
          <p>Puedes cambiarla o cancelarla hasta {formatDuration(rules.cancelNoticeMin) || "la hora de la cita"}{rules.cancelNoticeMin > 0 && " antes"}.</p>
          <Button asChild size="touch" className="mt-4"><Link href={`/cita/${token}/cambiar`}>Cambiar día u hora</Link></Button>
          <details className="mt-4">
            <summary className="w-fit cursor-pointer py-3 underline underline-offset-4">Cancelar la cita</summary>
            <form action={cancelAppointment.bind(null, token)} className="rounded border bg-card p-5">
              <p>La hora quedará libre para otra persona y no podrás recuperarla.</p>
              <Button size="touch" variant="outline" className="mt-4 border-destructive text-destructive">Sí, cancelar mi cita</Button>
            </form>
          </details>
        </div>
      )}
      {live && !changeable && (
        <p className="mt-8">
          Ya no se puede cambiar por la web. Llámanos al <a className="underline underline-offset-4" href={`tel:${business.phone}`}>{business.phone.replace("+34", "")}</a> o escríbenos por{" "}
          <a className="underline underline-offset-4" href={`https://wa.me/${business.whatsapp}`}>WhatsApp</a>.
        </p>
      )}
      {!live && <Button asChild size="touch" className="mt-8"><Link href="/reservar">Reservar otra cita</Link></Button>}
    </div>
  );
}

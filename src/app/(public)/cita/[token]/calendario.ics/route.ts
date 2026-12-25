import { getDb } from "@/db/client";
import { findByToken } from "@/lib/booking/manage";
import { toIcs } from "@/lib/email/ics";
import { getSettings } from "@/lib/settings";

export async function GET(_request: Request, { params }: RouteContext<"/cita/[token]/calendario.ics">): Promise<Response> {
  const db = await getDb();
  const [found, business] = await Promise.all([findByToken(db, (await params).token), getSettings(db, "business")]);
  if (!found || found.appointment.status === "cancelled") return new Response("No encontrada", { status: 404 });
  const { appointment, items, staffName } = found;
  const now = Date.now();
  const ics = toIcs({
    id: appointment.id, start: appointment.startAt.getTime(), end: appointment.endAt.getTime(), title: `Cita en ${business.name}`,
    location: `${business.street}, ${business.postalCode} ${business.city}`, description: `${items.map((i) => i.name).join(" + ")}\nCon ${staffName}`,
    stamp: now, sequence: Math.max(0, Math.floor((now - appointment.createdAt.getTime()) / 1000)),
  });
  return new Response(ics, { headers: { "content-type": "text/calendar; charset=utf-8", "cache-control": "no-store", "content-disposition": 'attachment; filename="cita.ics"' } });
}

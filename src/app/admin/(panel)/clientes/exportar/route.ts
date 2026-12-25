import { getDb } from "@/db/client";
import { getActor } from "@/lib/auth/actor";
import { can } from "@/lib/auth/permissions";
import { localDate } from "@/lib/booking/time";
import { customersCsv } from "@/lib/panel/customers";

export async function GET(): Promise<Response> {
  const actor = await getActor();
  if (!actor || !can(actor.role, "customers:manage")) return new Response("No autorizado", { status: 403 });
  return new Response(await customersCsv(await getDb(), actor), {
    headers: {
      "content-type": "text/csv; charset=utf-8", "cache-control": "no-store",
      "content-disposition": `attachment; filename="clientes-${localDate(Date.now())}.csv"`,
    },
  });
}

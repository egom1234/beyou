import { getDb } from "@/db/client";
import { getActor } from "@/lib/auth/actor";
import { can } from "@/lib/auth/permissions";
import { PanelError } from "@/lib/panel/core";
import { exportCustomer } from "@/lib/panel/customers";

export async function GET(_request: Request, { params }: RouteContext<"/admin/clientes/[id]/exportar">): Promise<Response> {
  const actor = await getActor();
  if (!actor || !can(actor.role, "customers:manage")) return new Response("No autorizado", { status: 403 });
  try {
    const data = await exportCustomer(await getDb(), actor, (await params).id);
    return new Response(JSON.stringify(data, null, 2), {
      headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "content-disposition": 'attachment; filename="datos-cliente.json"' },
    });
  } catch (error) {
    if (error instanceof PanelError) return new Response(error.message, { status: 404 });
    throw error;
  }
}

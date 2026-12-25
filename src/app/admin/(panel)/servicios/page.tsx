import { ArrowDown, ArrowUp } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { ActionButton, ActionForm } from "@/components/panel/action-form";
import { Card, Empty, Field, PageTitle, Provisional, TextInput } from "@/components/panel/ui";
import { Button } from "@/components/ui/button";
import { getDb } from "@/db/client";
import { requirePage } from "@/lib/auth/actor";
import { formatDuration, formatPrice } from "@/lib/booking/format";
import { listServices } from "@/lib/panel/services";
import { deleteCategory, moveCategory, moveService, saveCategory } from "../config-actions";

export const metadata: Metadata = { title: "Servicios" };

export default async function ServicesPage() {
  const actor = await requirePage("services:manage");
  const categories = await listServices(await getDb(), actor);
  const arrows = (name: string, move: (by: number) => ReturnType<typeof moveService>, first: boolean, last: boolean) => (
    <span className="flex">
      <ActionButton variant="ghost" className="size-11 px-0" aria-label={`Subir ${name}`} disabled={first} action={move.bind(null, -1)}><ArrowUp aria-hidden /></ActionButton>
      <ActionButton variant="ghost" className="size-11 px-0" aria-label={`Bajar ${name}`} disabled={last} action={move.bind(null, 1)}><ArrowDown aria-hidden /></ActionButton>
    </span>
  );
  return (
    <>
      <PageTitle action={<Button asChild size="touch" className="h-11 px-5"><Link href="/admin/servicios/nuevo">Nuevo servicio</Link></Button>}>Servicios</PageTitle>
      <div className="space-y-5">
        {categories.map((c, ci) => (
          <Card key={c.id} title={<span className="flex items-center justify-between gap-3">{c.name}{arrows(c.name, moveCategory.bind(null, c.id), ci === 0, ci === categories.length - 1)}</span>}>
            {c.services.length ? (
              <ul className="divide-y">
                {c.services.map((s, i) => (
                  <li key={s.id} className="flex items-center justify-between gap-3 py-2">
                    <Link href={`/admin/servicios/${s.id}`} className="min-w-0 flex-1 py-1 hover:underline">
                      <span className="font-medium">{s.name}</span>{!s.active && " (inactivo)"} {s.provisional && <Provisional />}
                      <span className="block text-sm text-muted-foreground">{formatPrice(s.priceCents, s.priceType === "from")}, {formatDuration(s.durationMin)}</span>
                    </Link>
                    {arrows(s.name, moveService.bind(null, s.id), i === 0, i === c.services.length - 1)}
                  </li>
                ))}
              </ul>
            ) : <Empty>Sin servicios.</Empty>}
            <details className="mt-3">
              <summary className="cursor-pointer py-2 text-sm underline underline-offset-4">Editar categoría</summary>
              <ActionForm action={saveCategory.bind(null, c.id)} submitLabel="Cambiar nombre" variant="outline" className="max-w-md"><Field label="Nombre"><TextInput name="name" defaultValue={c.name} required maxLength={60} /></Field></ActionForm>
              {c.services.length === 0 && <div className="mt-3"><ActionButton action={deleteCategory.bind(null, c.id)} confirm={`Se borrará la categoría ${c.name}.`} confirmLabel="Sí, borrar">Borrar categoría</ActionButton></div>}
            </details>
          </Card>
        ))}
        <Card title="Nueva categoría"><ActionForm action={saveCategory.bind(null, null)} submitLabel="Añadir categoría" variant="outline" resetOnSuccess className="max-w-md"><Field label="Nombre"><TextInput name="name" required maxLength={60} /></Field></ActionForm></Card>
      </div>
    </>
  );
}

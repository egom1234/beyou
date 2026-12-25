import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/panel/action-form";
import { ServiceFields } from "@/components/panel/service-fields";
import { Card, Check, Field, PageTitle, Select, TextArea, TextInput } from "@/components/panel/ui";
import { getDb } from "@/db/client";
import { requirePage } from "@/lib/auth/actor";
import { getService, listServices } from "@/lib/panel/services";
import { listStaff } from "@/lib/panel/team";
import { saveService } from "../../config-actions";

export const metadata: Metadata = { title: "Servicio" };
const euros = (cents: number) => (cents / 100).toFixed(2).replace(".", ",");

export default async function ServicePage({ params }: PageProps<"/admin/servicios/[id]">) {
  const actor = await requirePage("services:manage");
  const { id } = await params;
  const db = await getDb();
  const isNew = id === "nuevo";
  const [service, categories, team] = await Promise.all([isNew ? null : getService(db, actor, id), listServices(db, actor), listStaff(db, { activeOnly: true })]);
  if (!isNew && !service) notFound();
  return (
    <div className="max-w-3xl">
      <PageTitle>{service?.name ?? "Nuevo servicio"}</PageTitle>
      <Card>
        {!isNew && <p className="mb-5">Los cambios valen para citas nuevas. Las ya hechas conservan su precio y duración.</p>}
        <ActionForm action={saveService.bind(null, isNew ? null : id)} submitLabel="Guardar servicio" className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Nombre"><TextInput name="name" defaultValue={service?.name} required maxLength={80} /></Field>
            <Field label="Categoría"><Select name="categoryId" defaultValue={service?.categoryId}>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
            <Field label="Descripción" className="sm:col-span-2"><TextArea name="description" rows={2} defaultValue={service?.description} maxLength={300} /></Field>
            <Field label="Precio (€)"><TextInput name="price" inputMode="decimal" required defaultValue={service ? euros(service.priceCents) : ""} /></Field>
            <Field label="Tipo de precio"><Select name="priceType" defaultValue={service?.priceType}><option value="fixed">Precio fijo</option><option value="from">Desde</option></Select></Field>
          </div>
          <ServiceFields phases={service?.phases ?? [{ kind: "active", durationMin: 30 }]} extras={(service?.extras ?? []).map((e) => ({ id: e.id, name: e.name, price: euros(e.priceCents), extraMin: e.extraMin }))} />
          <Field label="Margen de limpieza (min)" className="max-w-52"><TextInput name="cleanupMin" type="number" min={0} max={120} required defaultValue={service?.cleanupMin ?? 5} /></Field>
          <fieldset>
            <legend className="mb-1 font-medium">Quién lo realiza</legend>
            {team.map((s) => <Check key={s.id} name="staffIds" value={s.id} label={s.name} defaultChecked={service?.staffIds.includes(s.id) ?? true} />)}
          </fieldset>
          <fieldset>
            <legend className="mb-1 font-medium">Opciones</legend>
            <Check name="active" label="Activo" hint="Si lo desactivas, deja de ofrecerse." defaultChecked={service?.active ?? true} />
            <Check name="releaseDuringWait" label="Atender a otra persona durante la espera" defaultChecked={service?.releaseDuringWait ?? false} />
            <Check name="allergyNotice" label="Mostrar el aviso de alergia al reservar" defaultChecked={service?.allergyNotice ?? false} />
            <Check name="provisional" label="Datos provisionales" hint="Desmárcalo cuando confirmes precio y duración. Solo se ve en el panel." defaultChecked={service?.provisional ?? false} />
          </fieldset>
        </ActionForm>
      </Card>
    </div>
  );
}

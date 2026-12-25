import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionButton, ActionForm } from "@/components/panel/action-form";
import { AppointmentList } from "@/components/panel/appointment-list";
import { Card, Empty, Field, PageTitle, TextArea, TextInput } from "@/components/panel/ui";
import { Button } from "@/components/ui/button";
import { getDb } from "@/db/client";
import { requirePage } from "@/lib/auth/actor";
import { formatLongDate, formatPrice } from "@/lib/booking/format";
import { listAppointments } from "@/lib/panel/agenda";
import { getCustomer } from "@/lib/panel/customers";
import { addFormula, anonymizeCustomer, deleteFormula, mergeCustomer, saveCustomer, toggleMarketing } from "../../config-actions";

export const metadata: Metadata = { title: "Cliente" };

export default async function CustomerPage({ params }: PageProps<"/admin/clientes/[id]">) {
  const actor = await requirePage("customers:manage");
  const { id } = await params;
  const db = await getDb();
  const [found, history] = await Promise.all([getCustomer(db, actor, id), listAppointments(db, actor, { customerId: id, newestFirst: true, limit: 200 })]);
  if (!found || found.customer.anonymizedAt) notFound();
  const { customer, formulas, duplicates } = found;
  const stats = [["Visitas", found.visits], ["Gasto", formatPrice(found.spentCents)], ["Ausencias", found.noShows], ["Cancelaciones", found.cancellations]];
  return (
    <>
      <PageTitle action={<Button asChild size="touch" className="h-11 px-5"><Link href={`/admin/reservas/nueva?cliente=${id}`}>Nueva cita</Link></Button>}>{customer.name}</PageTitle>
      <dl className="mb-5 grid grid-cols-2 rounded border bg-card sm:grid-cols-4">
        {stats.map(([label, value]) => <div key={label} className="p-4"><dt className="text-sm text-muted-foreground">{label}</dt><dd className="text-2xl">{value}</dd></div>)}
      </dl>
      {duplicates.length > 0 && (
        <Card title="Posibles duplicados" className="mb-5">
          <ul className="divide-y">
            {duplicates.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <p><Link href={`/admin/clientes/${d.id}`} className="underline underline-offset-4">{d.name}</Link><span className="block text-sm text-muted-foreground">{[d.phone, d.email].filter(Boolean).join(", ")}</span></p>
                <ActionButton action={mergeCustomer.bind(null, id, d.id)} confirm={`Las citas, notas y fórmulas de ${d.name} pasarán a esta ficha y la otra se borrará. No se puede deshacer.`} confirmLabel="Sí, fusionar">Fusionar en esta ficha</ActionButton>
              </li>
            ))}
          </ul>
        </Card>
      )}
      <div className="grid items-start gap-5 xl:grid-cols-2">
        <Card title="Datos">
          <ActionForm key={`${customer.phone}${customer.email}${customer.notes}`} action={saveCustomer.bind(null, id)} submitLabel="Guardar datos">
            <Field label="Nombre"><TextInput name="name" defaultValue={customer.name} required /></Field>
            <Field label="Teléfono"><TextInput name="phone" type="tel" defaultValue={customer.phone ?? ""} /></Field>
            <Field label="Email"><TextInput name="email" type="email" defaultValue={customer.email ?? ""} /></Field>
            <Field label="Notas" hint="Evita datos de salud: tienen protección especial."><TextArea name="notes" maxLength={2000} defaultValue={customer.notes} /></Field>
          </ActionForm>
        </Card>
        <Card title="Fórmulas de color">
          <ActionForm action={addFormula.bind(null, id)} submitLabel="Añadir fórmula" resetOnSuccess variant="outline">
            <Field label="Fórmula nueva"><TextArea name="formula" rows={2} maxLength={1000} required /></Field>
          </ActionForm>
          <ul className="mt-4 divide-y">
            {formulas.map((f) => (
              <li key={f.id} className="flex items-start justify-between gap-3 py-3">
                <p className="whitespace-pre-wrap">{f.formula}<span className="block text-sm text-muted-foreground">{formatLongDate(f.createdAt.getTime())}{f.author && `, ${f.author}`}</span></p>
                <ActionButton action={deleteFormula.bind(null, id, f.id)} confirm="Se borrará esta fórmula." confirmLabel="Sí, borrar">Borrar</ActionButton>
              </li>
            ))}
          </ul>
        </Card>
        <Card title="Historial" className="xl:col-span-2">{history.length ? <AppointmentList entries={history} showDate /> : <Empty>Todavía no tiene citas.</Empty>}</Card>
        <Card title="Privacidad" className="xl:col-span-2">
          <p>Novedades y promociones: {found.marketing ? "las acepta" : "no las acepta"}.</p>
          <div className="mt-4 flex flex-wrap gap-3">
            <ActionButton action={toggleMarketing.bind(null, id, !found.marketing)} confirm={found.marketing ? "Dejará de recibir novedades." : "Hazlo solo si el cliente te lo ha pedido expresamente."}>{found.marketing ? "Retirar permiso" : "Anotar permiso"}</ActionButton>
            <Button asChild variant="outline" className="h-11 px-4 text-base"><a href={`/admin/clientes/${id}/exportar`} download>Exportar sus datos</a></Button>
            <ActionButton action={anonymizeCustomer.bind(null, id)} className="border-destructive text-destructive" confirm={`Se borrarán para siempre los datos de ${customer.name}. Sus citas pasadas seguirán contando en los informes, sin identificarle.`} confirmLabel="Sí, eliminar datos">Eliminar sus datos</ActionButton>
          </div>
        </Card>
      </div>
    </>
  );
}

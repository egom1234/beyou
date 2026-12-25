import type { Metadata } from "next";
import Image from "next/image";
import { notFound } from "next/navigation";
import { ActionButton, ActionForm } from "@/components/panel/action-form";
import { ClosureForm } from "@/components/panel/closure-form";
import { ImageUpload } from "@/components/panel/image-upload";
import { Card, Check, Empty, Field, PageTitle, TextArea, TextInput } from "@/components/panel/ui";
import { WeekEditor } from "@/components/panel/week-editor";
import { getDb } from "@/db/client";
import { requirePage } from "@/lib/auth/actor";
import { formatLongDate, formatTime } from "@/lib/booking/format";
import { localDate } from "@/lib/booking/time";
import { listServices } from "@/lib/panel/services";
import { getSalonHours } from "@/lib/panel/settings";
import { getStaff } from "@/lib/panel/team";
import { deleteAbsence } from "../../agenda-actions";
import { removeStaffPhoto, saveStaff } from "../../config-actions";

export const metadata: Metadata = { title: "Profesional" };

export default async function StaffPage({ params }: PageProps<"/admin/equipo/[id]">) {
  const actor = await requirePage("team:manage");
  const { id } = await params;
  const db = await getDb();
  const isNew = id === "nuevo";
  const [person, categories, hours] = await Promise.all([isNew ? null : getStaff(db, actor, id), listServices(db, actor), getSalonHours(db)]);
  if (!isNew && !person) notFound();
  const when = (d: Date) => `${formatLongDate(d.getTime())}, ${formatTime(d.getTime())}`;
  return (
    <div className="max-w-3xl space-y-5">
      <PageTitle>{person?.name ?? "Nuevo profesional"}</PageTitle>
      <Card>
        <ActionForm action={saveStaff.bind(null, isNew ? null : id)} submitLabel="Guardar ficha" className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-[1fr_6rem]">
            <Field label="Nombre"><TextInput name="name" required maxLength={60} defaultValue={person?.name} /></Field>
            <Field label="Color"><TextInput name="color" type="color" defaultValue={person?.color ?? "#8a7566"} className="p-1" /></Field>
            <Field label="Presentación (opcional)" className="sm:col-span-2"><TextArea name="bio" maxLength={500} defaultValue={person?.bio} /></Field>
          </div>
          <div>
            <Check name="active" label="Activo" defaultChecked={person?.active ?? true} />
            <Check name="onlineBookable" label="Acepta reservas online" defaultChecked={person?.onlineBookable ?? true} />
            <Check name="provisional" label="Datos provisionales" hint="Solo se ve en el panel." defaultChecked={person?.provisional ?? false} />
          </div>
          <fieldset><legend className="mb-2 font-medium">Turnos</legend><WeekEditor name="shifts" value={person?.shifts ?? hours} emptyLabel="No trabaja" /></fieldset>
          <fieldset><legend className="mb-2 font-medium">Descansos</legend><WeekEditor name="breaks" value={person?.breaks ?? []} emptyLabel="Sin descanso" /></fieldset>
          <fieldset>
            <legend className="mb-1 font-medium">Servicios que realiza</legend>
            <div className="grid sm:grid-cols-2">{categories.flatMap((c) => c.services).map((s) => <Check key={s.id} name="serviceIds" value={s.id} label={s.name} defaultChecked={person?.serviceIds.includes(s.id) ?? true} />)}</div>
          </fieldset>
        </ActionForm>
      </Card>
      {person && (
        <Card title="Foto">
          <p className="mb-4">Sale en la página Equipo de la web. Pide antes su permiso.</p>
          {person.imageId && (
            <div className="mb-5">
              <Image src={`/imagenes/${person.imageId}`} alt={`Foto de ${person.name}`} width={600} height={750} unoptimized className="mb-3 aspect-4/5 w-40 rounded object-cover" />
              <ActionButton action={removeStaffPhoto.bind(null, person.id)} confirm="Se borrará la foto para siempre." confirmLabel="Sí, borrar">Borrar foto</ActionButton>
            </div>
          )}
          <ImageUpload staffId={person.id} />
        </Card>
      )}
      {person && (
        <Card title="Vacaciones y ausencias">
          {person.absences.length ? (
            <ul className="mb-6 divide-y">
              {person.absences.map((a) => (
                <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <p>{when(a.startAt)} a {when(a.endAt)}{a.reason && `. ${a.reason}`}</p>
                  <ActionButton action={deleteAbsence.bind(null, a.id)} confirm="Se quitará la ausencia y esas horas volverán a ofrecerse.">Quitar</ActionButton>
                </li>
              ))}
            </ul>
          ) : <Empty>Ninguna prevista.</Empty>}
          <ClosureForm today={localDate(new Date().getTime())} staff={[]} staffId={person.id} />
        </Card>
      )}
    </div>
  );
}

import type { Metadata } from "next";
import { ActionButton, ActionForm } from "@/components/panel/action-form";
import { ClosureForm } from "@/components/panel/closure-form";
import { Card, Empty, Field, PageTitle, Select, TextInput } from "@/components/panel/ui";
import { getDb } from "@/db/client";
import { requirePage } from "@/lib/auth/actor";
import { formatLongDate, formatTime } from "@/lib/booking/format";
import { localDate } from "@/lib/booking/time";
import { listExceptions } from "@/lib/panel/closures";
import { listStaff } from "@/lib/panel/team";
import { getSettings } from "@/lib/settings";
import { deleteException, saveOpening, togglePause } from "../agenda-actions";

export const metadata: Metadata = { title: "Abrir y cerrar" };

export default async function ClosuresPage() {
  const actor = await requirePage("closures:manage");
  const db = await getDb();
  const [rules, exceptions, team] = await Promise.all([getSettings(db, "booking"), listExceptions(db, actor), listStaff(db, { activeOnly: true })]);
  const today = localDate(new Date().getTime());
  const when = (d: Date) => `${formatLongDate(d.getTime())}, ${formatTime(d.getTime())}`;
  return (
    <>
      <PageTitle>Abrir y cerrar</PageTitle>
      <Card className="mb-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-2xl">Reservas online: {rules.paused ? "en pausa" : "abiertas"}</h2>
            <p className="mt-1">{rules.paused ? "La web pide llamar o escribir por WhatsApp. Las citas ya hechas siguen en pie." : "Al pausar, nadie puede reservar ni cambiar citas por la web. Las citas ya hechas siguen en pie."}</p>
          </div>
          <ActionButton variant="default" action={togglePause.bind(null, !rules.paused)}>{rules.paused ? "Reactivar reservas" : "Pausar reservas"}</ActionButton>
        </div>
      </Card>
      <div className="grid items-start gap-5 xl:grid-cols-2">
        <Card title="Cerrar"><ClosureForm today={today} staff={team} /></Card>
        <Card title="Abrir excepcionalmente">
          <ActionForm action={saveOpening} submitLabel="Abrir" resetOnSuccess>
            <p>Para trabajar un festivo o un día que normalmente cerráis. Un cierre siempre tiene prioridad.</p>
            <Field label="Quién trabaja"><Select name="staffId" defaultValue=""><option value="">Todo el equipo</option>{team.map((s) => <option key={s.id} value={s.id}>Solo {s.name}</option>)}</Select></Field>
            <Field label="Día"><TextInput type="date" name="date" min={today} required /></Field>
            <div className="grid grid-cols-2 gap-4">
              <Field label="De"><TextInput type="time" name="from" required /></Field>
              <Field label="A"><TextInput type="time" name="to" required /></Field>
            </div>
            <Field label="Motivo (opcional)"><TextInput name="reason" maxLength={200} /></Field>
          </ActionForm>
        </Card>
      </div>
      <Card title="Programado" className="mt-5">
        {exceptions.length ? (
          <ul className="divide-y">
            {exceptions.map((e) => (
              <li key={e.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <p><span className="font-medium">{e.kind === "closed" ? "Cerrado" : "Abierto"}</span>, {e.staffName ?? "todo el salón"}: {when(e.startAt)} a {when(e.endAt)}{e.reason && `. ${e.reason}`}</p>
                <ActionButton action={deleteException.bind(null, e.id)} confirm={e.kind === "closed" ? "Se quitará el cierre y esas horas volverán a ofrecerse." : "Se quitará la apertura. Las citas que ya haya seguirán en pie."}>Quitar</ActionButton>
              </li>
            ))}
          </ul>
        ) : <Empty>No hay cierres ni aperturas previstos.</Empty>}
      </Card>
    </>
  );
}

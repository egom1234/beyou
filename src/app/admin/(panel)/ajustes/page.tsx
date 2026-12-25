import type { Metadata } from "next";
import Link from "next/link";
import { ActionButton, ActionForm } from "@/components/panel/action-form";
import { Card, Check, Field, PageTitle, Select, TextArea, TextInput } from "@/components/panel/ui";
import { WeekEditor } from "@/components/panel/week-editor";
import { getDb, getEnv } from "@/db/client";
import { requirePage } from "@/lib/auth/actor";
import { formatDay } from "@/lib/booking/format";
import { localDate } from "@/lib/booking/time";
import { emailConfigured } from "@/lib/email/sender";
import { getSalonHours, listHolidays } from "@/lib/panel/settings";
import { getSettings } from "@/lib/settings";
import { deleteHoliday, saveBusiness, saveHoliday, saveHours, saveRules, saveSite } from "../config-actions";

export const metadata: Metadata = { title: "Ajustes" };
const SCOPES = { national: "Nacional", catalonia: "Cataluña", local: "Local" };

export default async function SettingsPage() {
  await requirePage("settings:manage");
  const db = await getDb();
  const [env, business, site, rules, hours, holidays] = await Promise.all([getEnv(), getSettings(db, "business"), getSettings(db, "site"), getSettings(db, "booking"), getSalonHours(db), listHolidays(db)]);
  const pending = [
    ...(env.TURNSTILE_SITE_KEY && env.TURNSTILE_SECRET_KEY ? [] : ["Turnstile, la protección contra reservas automáticas."]),
    ...(emailConfigured(env) ? [] : ["El envío de emails. Los clientes no reciben ninguno."]),
  ];
  const today = localDate(new Date().getTime());
  const text = (name: keyof typeof business, label: string, hint?: string) => <Field label={label} {...(hint ? { hint } : {})}><TextInput name={name} defaultValue={business[name]} maxLength={120} /></Field>;
  return (
    <>
      <PageTitle>Ajustes</PageTitle>
      <nav aria-label="Más ajustes" className="mb-5 flex gap-6 underline underline-offset-4"><Link className="py-2" href="/admin/ajustes/usuarios">Usuarios</Link><Link className="py-2" href="/admin/ajustes/galeria">Galería</Link><Link className="py-2" href="/admin/ajustes/emails">Emails</Link></nav>
      <div className="grid items-start gap-5 xl:grid-cols-2">
        <div className="grid min-w-0 gap-5">
          <Card title="Negocio">
            <ActionForm action={saveBusiness} submitLabel="Guardar negocio">
              {text("name", "Nombre")}{text("street", "Calle y número")}
              <div className="grid grid-cols-2 gap-4">{text("postalCode", "Código postal")}{text("city", "Población")}</div>
              {text("province", "Provincia")}{text("phone", "Teléfono", "Con prefijo: +34651735956")}{text("whatsapp", "WhatsApp", "Con prefijo y sin signos: 34651735956")}
              {text("instagram", "Instagram")}{text("email", "Email", "Pendiente de confirmar. Aquí llegan los avisos de citas hechas por la web.")}
            </ActionForm>
          </Card>
          <Card title="Reservas online">
            <ActionForm action={saveRules} submitLabel="Guardar reservas">
              <Field label="Una hora libre cada"><Select name="slotIntervalMin" defaultValue={rules.slotIntervalMin}>{[...new Set([5, 10, 15, 20, 30, 60, rules.slotIntervalMin])].sort((a, b) => a - b).map((m) => <option key={m} value={m}>{m} minutos</option>)}</Select></Field>
              <Field label="Antelación mínima (horas)"><TextInput type="number" name="minNoticeHours" min={0} max={720} step="0.5" required defaultValue={rules.minNoticeMin / 60} /></Field>
              <Field label="Antelación máxima (días)"><TextInput type="number" name="maxAdvanceDays" min={1} max={365} required defaultValue={rules.maxAdvanceDays} /></Field>
              <Field label="Cancelar o cambiar por la web hasta (horas antes)"><TextInput type="number" name="cancelNoticeHours" min={0} max={720} step="0.5" required defaultValue={rules.cancelNoticeMin / 60} /></Field>
              <Field label="Confirmación"><Select name="confirmation" defaultValue={rules.autoConfirm ? "auto" : "manual"}><option value="auto">Automática</option><option value="manual">Manual, la revisa el salón</option></Select></Field>
              <Field label="Aviso de alergia"><TextArea name="allergyNotice" maxLength={500} required defaultValue={rules.allergyNotice} /></Field>
            </ActionForm>
          </Card>
        </div>
        <div className="grid min-w-0 gap-5">
          <Card title="Web y datos legales">
              {pending.length > 0 && (
              <div role="note" className="mb-5 border-l-4 border-destructive pl-4">
                <p className="font-medium">Falta configurar en el servidor:</p>
                <ul className="list-disc pl-5">{pending.map((p) => <li key={p}>{p}</li>)}</ul>
              </div>
            )}
          <ActionForm action={saveSite} submitLabel="Guardar web">
              <Check name="published" label="Web lista para el público" hint="Quita el aviso de web en preparación, oculta los profesionales provisionales y permite que Google la muestre. Márcalo cuando precios, horario y equipo sean los reales." defaultChecked={site.published} />
              <Field label="Titular" hint="Persona o empresa. Sale en el aviso legal."><TextInput name="legalName" maxLength={120} defaultValue={site.legalName} /></Field>
              <Field label="NIF"><TextInput name="taxId" maxLength={20} defaultValue={site.taxId} /></Field>
            </ActionForm>
          </Card>
          <Card title="Horario del salón"><ActionForm action={saveHours} submitLabel="Guardar horario"><p>Horario provisional hasta que lo confirmes. Los turnos de cada persona se cambian en Equipo.</p><WeekEditor name="hours" value={hours} emptyLabel="Cerrado" /></ActionForm></Card>
          <Card title="Festivos">
            <p>Compruébalos cada año con el calendario oficial. Faltan los dos festivos locales de Parets del Vallès.</p>
            <ul className="my-4 divide-y">
              {holidays.filter((h) => h.date >= today).map((h) => (
                <li key={h.date} className="flex items-center justify-between gap-3 py-2">
                  <span><span className="inline-block first-letter:uppercase">{formatDay(h.date)}</span> de {h.date.slice(0, 4)}: {h.name}<span className="block text-sm text-muted-foreground">{SCOPES[h.scope]}</span></span>
                  <ActionButton action={deleteHoliday.bind(null, h.date)} confirm={`Se quitará ${h.name} y ese día seguirá el horario normal.`} aria-label={`Quitar ${h.name}`}>Quitar</ActionButton>
                </li>
              ))}
            </ul>
            <ActionForm action={saveHoliday} submitLabel="Añadir festivo" variant="outline" resetOnSuccess>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Fecha"><TextInput type="date" name="date" min={today} required /></Field>
                <Field label="Ámbito"><Select name="scope" defaultValue="local">{Object.entries(SCOPES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</Select></Field>
              </div>
              <Field label="Nombre"><TextInput name="name" required maxLength={80} /></Field>
            </ActionForm>
          </Card>
        </div>
      </div>
    </>
  );
}

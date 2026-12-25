import type { Metadata } from "next";
import Link from "next/link";
import { ActionButton, ActionForm } from "@/components/panel/action-form";
import { Card, Empty, Field, PageTitle, TextArea, TextInput } from "@/components/panel/ui";
import { getDb } from "@/db/client";
import { requirePage } from "@/lib/auth/actor";
import { formatLongDate, formatTime } from "@/lib/booking/format";
import { emailsEnabled } from "@/lib/email/deliver";
import { type EmailKind, PLACEHOLDERS, SALON_NOTICES, TEMPLATES } from "@/lib/email/templates";
import { listEmails, listTemplates } from "@/lib/panel/emails";
import { resetEmail, saveEmail, testEmail } from "../../config-actions";

export const metadata: Metadata = { title: "Emails" };
const NAMES: Record<EmailKind, string> = { ...(Object.fromEntries(Object.entries(TEMPLATES).map(([k, t]) => [k, t.name])) as Record<keyof typeof TEMPLATES, string>), ...SALON_NOTICES };
const STATUS = { queued: "En cola", sending: "Enviando", sent: "Enviado", stored: "Guardado, sin enviar", failed: "Ha fallado", skipped: "No enviado: sin dirección o ya no procedía" };

export default async function EmailsPage() {
  const actor = await requirePage("settings:manage");
  const db = await getDb();
  const [templates, log, enabled] = await Promise.all([listTemplates(db, actor), listEmails(db, actor), emailsEnabled()]);
  return (
    <>
      <PageTitle>Emails</PageTitle>
      {!enabled && <p role="note" className="mb-5 border-l-4 border-destructive bg-card p-4">Los emails no salen todavía: falta configurar Resend y el remitente. Mientras tanto se guardan aquí y puedes leerlos abajo, pero los clientes no reciben nada.</p>}
      <Card title="Textos" className="mb-5">
        <p>Escribe estos campos entre llaves y se rellenan con los datos de cada cita:</p>
        <dl className="my-4 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
          {Object.entries(PLACEHOLDERS).map(([key, label]) => <div key={key} className="flex gap-2"><dt className="font-medium">{`{${key}}`}</dt><dd>{label}</dd></div>)}
        </dl>
        <div className="divide-y border-t">
          {templates.map((t) => (
            <details key={t.key}>
              <summary className="cursor-pointer py-3 font-medium">{t.name}{t.edited && " (editado)"}</summary>
              <div className="pb-5">
                <ActionForm key={`${t.subject}${t.body}`} action={saveEmail.bind(null, t.key)} submitLabel="Guardar texto">
                  <Field label="Asunto"><TextInput name="subject" required maxLength={150} defaultValue={t.subject} /></Field>
                  <Field label="Texto"><TextArea name="body" required maxLength={4000} rows={14} defaultValue={t.body} /></Field>
                </ActionForm>
                <div className="mt-3 flex flex-wrap gap-3">
                  <ActionButton action={testEmail.bind(null, t.key)}>{enabled ? "Enviarme una prueba" : "Crear una prueba"}</ActionButton>
                  {t.edited && <ActionButton action={resetEmail.bind(null, t.key)} confirm="Se perderá tu texto y volverá el original.">Volver al texto original</ActionButton>}
                </div>
              </div>
            </details>
          ))}
        </div>
      </Card>
      <Card title="Últimos emails">
        {log.length ? (
          <ul className="divide-y">
            {log.map((l) => (
              <li key={l.id} className="py-3">
                <p><span className="font-medium">{l.dedupeKey.startsWith("test:") && "Prueba: "}{NAMES[l.template as EmailKind] ?? l.template}</span>. {STATUS[l.status]}, {formatLongDate(l.createdAt.getTime())}, {formatTime(l.createdAt.getTime())}</p>
                {l.error && <p className="text-sm text-destructive">{l.error}{l.nextAttemptAt ? ". Se volverá a intentar." : ". No se volverá a intentar."}</p>}
                <p className="flex gap-4 text-sm underline underline-offset-4">
                  {l.appointmentId && <Link className="py-1" href={`/admin/reservas/${l.appointmentId}`}>Ver cita</Link>}
                  {l.eventRequestId && <Link className="py-1" href="/admin/eventos">Ver eventos</Link>}
                  {l.status === "stored" && <Link className="py-1" href={`/admin/ajustes/emails/${l.id}`}>Leer email</Link>}
                </p>
              </li>
            ))}
          </ul>
        ) : <Empty>Todavía no hay ninguno.</Empty>}
      </Card>
    </>
  );
}

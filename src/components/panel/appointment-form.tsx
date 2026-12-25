"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { type AgendaResult, createAppointment, editAppointment, findCustomers, panelWeek } from "@/app/admin/(panel)/agenda-actions";
import { WeekPicker } from "@/components/booking/week-picker";
import { Button } from "@/components/ui/button";
import type { Catalogue } from "@/lib/booking/catalogue";
import type { Week } from "@/lib/booking/week";
import { CONNECTION_ERROR } from "@/lib/panel/result";
import { Feedback } from "./action-form";
import { type Selection, ServicePicker } from "./service-picker";
import { Check, Field, Select, TextArea, TextInput } from "./ui";

type Person = { id: string; name: string; phone: string | null; email: string | null };
type Props = {
  catalogue: Catalogue;
  /** Stylists that can be chosen. */
  staff: { id: string; name: string }[];
  initial: { date: string; time: string; staffId: string; notes: string; price: string; customer: Person | null };
  /** Present when editing. */
  appointmentId?: string;
};
const outline = "h-11 px-4 text-base";
const madrid = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Madrid", dateStyle: "short", timeStyle: "short" });

export function AppointmentForm({ catalogue, staff, initial, appointmentId }: Props) {
  const router = useRouter();
  const [selection, setSelection] = useState<Selection>([]);
  const [replace, setReplace] = useState(false);
  const [customer, setCustomer] = useState<Person | null>(initial.customer);
  const [isNew, setIsNew] = useState(false);
  const [found, setFound] = useState<Person[] | null>(null);
  const [search, setSearch] = useState("");
  const [when, setWhen] = useState({ date: initial.date, time: initial.time });
  const [staffId, setStaffId] = useState(initial.staffId);
  const [week, setWeek] = useState<Week | null>(null);
  const [result, setResult] = useState<AgendaResult | null>(null);
  const [pending, startTransition] = useTransition();
  const editing = appointmentId !== undefined;
  const outside = result !== null && !result.ok && "outside" in result;

  const find = () => startTransition(async () => setFound(await findCustomers(search).catch(() => [])));
  const loadWeek = (from: string | null) => startTransition(async () => setWeek(await panelWeek(selection, staffId, from).catch(() => null)));
  const shift = (days: number) => {
    const day = new Date(`${week!.from}T12:00:00Z`);
    day.setUTCDate(day.getUTCDate() + days);
    loadWeek(day.toISOString().slice(0, 10));
  };
  function submit(form: FormData) {
    startTransition(async () => {
      const next = await (editing ? editAppointment(appointmentId, form) : createAppointment(form))
        .catch((): AgendaResult => ({ ok: false, error: CONNECTION_ERROR }));
      setResult(next);
      if (next.ok) {
        setReplace(false);
        setSelection([]);
        if (next.redirect) router.push(next.redirect);
      }
    });
  }

  return (
    <form className="space-y-5" onSubmit={(event) => { event.preventDefault(); submit(new FormData(event.currentTarget)); }}>
      {!editing && (
        <fieldset className="space-y-3">
          <legend className="text-sm font-medium">Cliente</legend>
          {customer ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded border p-3">
              <span>{customer.name}<span className="block text-sm text-muted-foreground">{[customer.phone, customer.email].filter(Boolean).join(", ")}</span></span>
              <input type="hidden" name="customerId" value={customer.id} />
              <Button type="button" variant="outline" className={outline} onClick={() => setCustomer(null)}>Cambiar</Button>
            </div>
          ) : isNew ? (
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Nombre" className="sm:col-span-2"><TextInput name="name" required defaultValue={search} /></Field>
              <Field label="Teléfono"><TextInput name="phone" type="tel" /></Field>
              <Field label="Email"><TextInput name="email" type="email" /></Field>
              <Button type="button" variant="outline" className={outline} onClick={() => setIsNew(false)}>Buscar un cliente existente</Button>
            </div>
          ) : (
            <>
              <div className="flex gap-2">
                <TextInput type="search" value={search} aria-label="Buscar cliente por nombre, teléfono o email" placeholder="Nombre, teléfono o email" onChange={(e) => setSearch(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); find(); } }} />
                <Button type="button" variant="outline" className={outline} disabled={pending} onClick={find}>Buscar</Button>
              </div>
              {found && (
                <ul className="divide-y rounded border" aria-label="Resultados">
                  {found.map((p) => (
                    <li key={p.id}><button type="button" className="w-full px-3 py-2.5 text-left hover:bg-secondary" onClick={() => setCustomer(p)}>{p.name}<span className="block text-sm text-muted-foreground">{[p.phone, p.email].filter(Boolean).join(", ")}</span></button></li>
                  ))}
                  {found.length === 0 && <li className="px-3 py-2.5">No hay nadie con esos datos.</li>}
                </ul>
              )}
              <Button type="button" variant="outline" className={outline} onClick={() => setIsNew(true)}>Cliente nuevo</Button>
            </>
          )}
        </fieldset>
      )}

      {editing && <Check label="Cambiar los servicios" hint="Se recalculan precio y duración con las tarifas de hoy." checked={replace} onChange={(e) => { setReplace(e.target.checked); setSelection([]); }} />}
      {(!editing || replace) && <ServicePicker catalogue={catalogue} value={selection} onChange={(v) => { setSelection(v); setWeek(null); }} />}
      <input type="hidden" name="selection" value={JSON.stringify(editing && !replace ? null : selection)} />

      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Profesional">
          <Select name="staffId" required value={staffId} onChange={(e) => { setStaffId(e.target.value); setWeek(null); }}>
            <option value="" disabled>Elige</option>
            {staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </Select>
        </Field>
        <Field label="Fecha"><TextInput name="date" type="date" required value={when.date} onChange={(e) => setWhen({ ...when, date: e.target.value })} /></Field>
        <Field label="Hora"><TextInput name="time" type="time" step={300} required value={when.time} onChange={(e) => setWhen({ ...when, time: e.target.value })} /></Field>
      </div>
      {!editing && (week ? (
        <div className="rounded border p-4">
          <WeekPicker week={week} loading={pending} selected={null} onNavigate={shift} onSelect={(start) => {
            const [date, time] = madrid.format(start).split(" ");
            setWhen({ date: date!, time: time! });
            setWeek(null);
          }} />
        </div>
      ) : (
        <Button type="button" variant="outline" className={outline} disabled={selection.length === 0 || !staffId || pending} onClick={() => loadWeek(null)}>Ver huecos libres</Button>
      ))}
      {editing && !replace && <Field label="Precio (€)" className="max-w-40"><TextInput name="price" inputMode="decimal" required defaultValue={initial.price} /></Field>}
      {editing && replace && <input type="hidden" name="price" value="0" />}
      <Field label="Notas internas" hint="El cliente no las ve."><TextArea name="notes" maxLength={1000} defaultValue={initial.notes} /></Field>
      <Check name="notify" label="Avisar al cliente por email" hint={editing ? "Solo si cambian la hora, los servicios o el profesional." : "Si tiene email."} defaultChecked />
      <Feedback result={result} />
      {outside && <Check name="override" label="Guardar igualmente a esa hora" />}
      <Button size="touch" disabled={pending} className="h-11 px-5">{pending ? "Un momento…" : editing ? "Guardar cambios" : "Crear cita"}</Button>
    </form>
  );
}

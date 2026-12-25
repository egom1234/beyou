"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { type ClosureActionResult, saveClosure } from "@/app/admin/(panel)/agenda-actions";
import { Button } from "@/components/ui/button";
import { formatLongDate, formatTime } from "@/lib/booking/format";
import type { Affected } from "@/lib/panel/closures";
import { CONNECTION_ERROR } from "@/lib/panel/result";
import { Feedback } from "./action-form";
import { Check, Field, Select, TextInput } from "./ui";

/** With staffId it records an absence of that person; without it, a closure. */
export function ClosureForm({ today, staff, staffId }: { today: string; staff: { id: string; name: string }[]; staffId?: string }) {
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const [allDay, setAllDay] = useState(true);
  const [affected, setAffected] = useState<Affected[]>([]);
  const [decisions, setDecisions] = useState<Record<string, "keep" | "cancel">>({});
  const [result, setResult] = useState<ClosureActionResult | null>(null);
  const [pending, startTransition] = useTransition();
  const undecided = affected.filter((a) => !decisions[a.id]).length;
  const forget = () => { setAffected([]); setDecisions({}); setResult(null); };

  function nextDay(date: string) {
    const day = new Date(`${date}T12:00:00Z`);
    day.setUTCDate(day.getUTCDate() + 1);
    return day.toISOString().slice(0, 10);
  }
  function submit(form: FormData) {
    const text = (key: string) => String(form.get(key) ?? "");
    startTransition(async () => {
      const next = await saveClosure({
        kind: staffId ? "absence" : "closed", staffId: staffId ?? text("staffId"), reason: text("reason"), decisions,
        start: { date: from, time: allDay ? "00:00" : text("startTime") },
        end: allDay ? { date: nextDay(to), time: "00:00" } : { date: to, time: text("endTime") },
      }).catch((): ClosureActionResult => ({ ok: false, error: CONNECTION_ERROR }));
      if (next.ok && next.undecided) {
        setAffected(next.affected ?? []);
        setResult(null);
        return;
      }
      setResult(next);
      if (next.ok) {
        setAffected([]);
        setDecisions({});
      }
    });
  }

  return (
    <form className="space-y-4" onChange={(e) => { if (e.target instanceof HTMLInputElement && e.target.name.startsWith("decision")) return; forget(); }} onSubmit={(e) => { e.preventDefault(); submit(new FormData(e.currentTarget)); }}>
      {!staffId && (
        <Field label="Qué se cierra">
          <Select name="staffId" defaultValue=""><option value="">Todo el salón</option>{staff.map((s) => <option key={s.id} value={s.id}>Solo {s.name}</option>)}</Select>
        </Field>
      )}
      <div className="grid grid-cols-2 gap-4">
        <Field label="Desde"><TextInput type="date" name="from" required min={today} value={from} onChange={(e) => { setFrom(e.target.value); if (e.target.value > to) setTo(e.target.value); }} /></Field>
        <Field label="Hasta (incluido)"><TextInput type="date" name="to" required min={from} value={to} onChange={(e) => setTo(e.target.value)} /></Field>
      </div>
      <Check name="allDay" label="Días completos" checked={allDay} onChange={(e) => setAllDay(e.target.checked)} />
      {!allDay && (
        <div className="grid grid-cols-2 gap-4">
          <Field label="Hora de inicio"><TextInput type="time" name="startTime" required /></Field>
          <Field label="Hora de fin"><TextInput type="time" name="endTime" required /></Field>
        </div>
      )}
      <Field label="Motivo (opcional)" hint="Solo se ve en el panel."><TextInput name="reason" maxLength={200} /></Field>

      {affected.length > 0 && (
        <div role="alert" className="border-l-4 border-destructive bg-background p-4">
          <p className="font-medium">Hay {affected.length === 1 ? "1 cita" : `${affected.length} citas`} en ese periodo. Decide qué hacer con cada una.</p>
          <p className="mt-1 text-sm">Todavía no se ha guardado nada. Si cancelas, le enviaremos un email a quien tenga dirección; al resto, llámales tú.</p>
          <ul className="mt-3 divide-y">
            {affected.map((a) => (
              <li key={a.id} className="py-3">
                <p><Link href={`/admin/reservas/${a.id}`} target="_blank" className="font-medium underline underline-offset-4">{a.customerName}</Link>, {formatLongDate(a.startAt)}, {formatTime(a.startAt)}, con {a.staffName}{a.phone && <>, <a className="underline underline-offset-4" href={`tel:${a.phone}`}>{a.phone}</a></>}</p>
                <div role="radiogroup" aria-label={`Cita de ${a.customerName}`} className="mt-1 flex flex-wrap gap-x-6">
                  {([["keep", "Mantener"], ["cancel", "Cancelar"]] as const).map(([value, label]) => (
                    <label key={value} className="flex items-center gap-2 py-2">
                      <input type="radio" name={`decision-${a.id}`} className="size-5 accent-primary" checked={decisions[a.id] === value} onChange={() => setDecisions({ ...decisions, [a.id]: value })} />{label}
                    </label>
                  ))}
                </div>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-sm">Para moverla de día, abre la cita, cámbiala y vuelve a guardar el cierre.</p>
        </div>
      )}
      <Feedback result={result} />
      {result?.ok && Boolean(result.affected?.length) && (
        <p role="alert" className="border-l-4 border-destructive bg-background p-4">Alguien ha reservado mientras cerrabas y su cita sigue en pie: {result.affected!.map((a) => `${a.customerName}, ${formatTime(a.startAt)}`).join("; ")}.</p>
      )}
      <Button size="touch" className="h-11 px-5" disabled={pending || undecided > 0}>
        {pending ? "Comprobando…" : undecided > 0 ? `Faltan ${undecided} por decidir` : staffId ? "Guardar ausencia" : "Cerrar"}
      </Button>
    </form>
  );
}

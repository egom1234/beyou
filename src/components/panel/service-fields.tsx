"use client";

import { X } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { formatDuration } from "@/lib/booking/format";
import { Field, Select, TextInput } from "./ui";

type Phase = { kind: "active" | "wait"; durationMin: number };
type Extra = { id: string | null; name: string; price: string; extraMin: number };
type Keyed<T> = T & { key: number };

/** Phases and add-ons of a service, submitted as JSON. */
export function ServiceFields({ phases: initialPhases, extras: initialExtras }: { phases: Phase[]; extras: Extra[] }) {
  const [phases, setPhases] = useState<Keyed<Phase>[]>(initialPhases.map((p, key) => ({ ...p, key })));
  const [extras, setExtras] = useState<Keyed<Extra>[]>(initialExtras.map((e, key) => ({ ...e, key })));
  const [next, setNext] = useState(100);
  const change = <T extends { key: number }>(list: T[], key: number, value: Partial<T>) => list.map((x) => (x.key === key ? { ...x, ...value } : x));
  const total = phases.reduce((sum, p) => sum + (p.durationMin || 0), 0);
  return (
    <>
      <input type="hidden" name="phases" value={JSON.stringify(phases.map(({ kind, durationMin }) => ({ kind, durationMin })))} />
      <input type="hidden" name="extras" value={JSON.stringify(extras.map(({ id, name, price, extraMin }) => ({ id, name, price, extraMin })))} />
      <fieldset>
        <legend className="font-medium">Duración por fases{total > 0 && `: ${formatDuration(total)}`}</legend>
        <p className="mb-3 text-sm text-muted-foreground">Un tinte suele ser trabajo, espera y trabajo. Un corte, solo trabajo.</p>
        <ol className="space-y-2">
          {phases.map((p, i) => (
            <li key={p.key} className="flex items-center gap-2">
              <Select aria-label={`Fase ${i + 1}, tipo`} value={p.kind} onChange={(e) => setPhases(change(phases, p.key, { kind: e.target.value as Phase["kind"] }))}><option value="active">Trabajo</option><option value="wait">Espera</option></Select>
              <TextInput type="number" min={1} max={600} required aria-label={`Fase ${i + 1}, minutos`} value={p.durationMin || ""} onChange={(e) => setPhases(change(phases, p.key, { durationMin: e.target.valueAsNumber || 0 }))} className="max-w-24" />
              <span className="text-sm">min</span>
              <Button type="button" variant="ghost" className="size-11" aria-label={`Quitar fase ${i + 1}`} disabled={phases.length === 1} onClick={() => setPhases(phases.filter((x) => x.key !== p.key))}><X aria-hidden /></Button>
            </li>
          ))}
        </ol>
        <Button type="button" variant="outline" className="mt-3 h-11 px-4 text-base" disabled={phases.length >= 9} onClick={() => { setPhases([...phases, { key: next, kind: phases.at(-1)?.kind === "active" ? "wait" : "active", durationMin: 30 }]); setNext(next + 1); }}>Añadir fase</Button>
      </fieldset>
      <fieldset>
        <legend className="mb-3 font-medium">Suplementos</legend>
        <ul className="space-y-4">
          {extras.map((e, i) => (
            <li key={e.key} className="grid grid-cols-[1fr_1fr_auto] items-end gap-2 sm:grid-cols-[2fr_1fr_1fr_auto]">
              <Field label="Nombre" className="col-span-3 sm:col-span-1"><TextInput required value={e.name} onChange={(v) => setExtras(change(extras, e.key, { name: v.target.value }))} /></Field>
              <Field label="Precio (€)"><TextInput required inputMode="decimal" value={e.price} onChange={(v) => setExtras(change(extras, e.key, { price: v.target.value }))} /></Field>
              <Field label="Minutos más"><TextInput required type="number" min={0} max={300} value={Number.isNaN(e.extraMin) ? "" : e.extraMin} onChange={(v) => setExtras(change(extras, e.key, { extraMin: v.target.valueAsNumber }))} /></Field>
              <Button type="button" variant="ghost" className="size-11" aria-label={`Quitar suplemento ${e.name || i + 1}`} onClick={() => setExtras(extras.filter((x) => x.key !== e.key))}><X aria-hidden /></Button>
            </li>
          ))}
        </ul>
        <Button type="button" variant="outline" className="mt-3 h-11 px-4 text-base" disabled={extras.length >= 10} onClick={() => { setExtras([...extras, { key: next, id: null, name: "", price: "", extraMin: 0 }]); setNext(next + 1); }}>Añadir suplemento</Button>
      </fieldset>
    </>
  );
}

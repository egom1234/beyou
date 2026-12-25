"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { type EventResult, submitEvent } from "@/app/(public)/eventos/actions";
import { Input } from "@/components/ui/input";
import type { EventErrors, EventInput } from "@/lib/events";
import { ContactForm, type ContactSubmit, EMPTY_CONTACT } from "./contact-form";

const KINDS = [["wedding", "Boda"], ["ceremony", "Ceremonia"], ["communion", "Comunión"], ["other", "Otro evento"]] as const;
const MESSAGES = {
  INVALID: "Revisa los campos marcados.",
  SPAM: "No hemos podido verificar el envío. Espera unos minutos y vuelve a intentarlo, o llámanos.",
  NETWORK: "No se ha podido conectar. Comprueba tu conexión y vuelve a intentarlo.",
};
type Failure = { code: keyof typeof MESSAGES; errors?: Extract<EventResult, { ok: false }>["errors"] };

export function EventForm({ today, turnstileSiteKey }: { today: string; turnstileSiteKey: string | null }) {
  const [event, setEvent] = useState<EventInput>({ kind: "", date: "", place: "", people: "" });
  const [contact, setContact] = useState(EMPTY_CONTACT);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [done, setDone] = useState(false);
  const [pending, startTransition] = useTransition();
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (done) box.current?.querySelector("h2")?.focus();
    else if (failure?.errors) box.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [done, failure]);

  function send(data: ContactSubmit) {
    startTransition(async () => {
      setFailure(null);
      const result = await submitEvent({ ...data, event }).catch(() => ({ ok: false as const, code: "NETWORK" as const }));
      if (result.ok) setDone(true);
      else setFailure(result);
    });
  }

  if (done) {
    return (
      <div ref={box} role="status">
        <h2 tabIndex={-1} className="text-3xl outline-none">Hemos recibido tu petición</h2>
        <p className="mt-4 text-lg">Te llamaremos o escribiremos para hablarlo. La fecha todavía no está reservada.</p>
      </div>
    );
  }

  const errors: EventErrors = failure?.errors ?? {};
  const field = (key: keyof EventInput) => ({
    id: `event-${key}`, value: event[key], "aria-invalid": Boolean(errors[key]), "aria-describedby": errors[key] ? `event-${key}-error` : undefined,
    onChange: (e: { target: { value: string } }) => setEvent({ ...event, [key]: e.target.value }),
  });
  const error = (key: keyof EventInput) => errors[key] && <p id={`event-${key}-error`} className="mt-1.5 text-sm text-destructive">{errors[key]}</p>;
  const control = "mt-1.5 h-12 bg-card md:text-base";
  return (
    <div ref={box}>
      <ContactForm
        value={contact} onChange={setContact} onSubmit={send} errors={failure?.errors ?? {}} pending={pending}
        submitLabel="Enviar petición" notesLabel="Cuéntanos qué necesitas (opcional)" turnstileSiteKey={turnstileSiteKey}
      >
        <div>
          <label htmlFor="event-kind" className="font-medium">Tipo de evento</label>
          <select {...field("kind")} required className="mt-1.5 block h-12 w-full rounded-lg border border-input bg-card px-2.5 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive">
            <option value="" disabled>Elige una opción</option>
            {KINDS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
          {error("kind")}
        </div>
        <div className="grid gap-5 sm:grid-cols-2">
          <div>
            <label htmlFor="event-date" className="font-medium">Fecha (si la sabes)</label>
            <Input {...field("date")} type="date" min={today} className={control} />
            {error("date")}
          </div>
          <div>
            <label htmlFor="event-people" className="font-medium">Personas a peinar (opcional)</label>
            <Input {...field("people")} inputMode="numeric" maxLength={3} className={control} />
            {error("people")}
          </div>
        </div>
        <div>
          <label htmlFor="event-place" className="font-medium">Lugar del evento (opcional)</label>
          <Input {...field("place")} maxLength={120} className={control} />
          {error("place")}
        </div>
      </ContactForm>
      {failure && <p role="alert" className="mt-6 border-l-4 border-destructive bg-card p-4">{MESSAGES[failure.code]}</p>}
    </div>
  );
}

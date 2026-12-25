"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { type Choice, getWeek, submitBooking, submitWaitlist } from "@/app/(public)/reservar/actions";
import { Button } from "@/components/ui/button";
import type { Catalogue } from "@/lib/booking/catalogue";
import type { ContactErrors } from "@/lib/booking/contact";
import { formatDuration, formatLongDate, formatPrice, formatTime } from "@/lib/booking/format";
import type { Week } from "@/lib/booking/week";
import { ContactForm, type ContactSubmit, EMPTY_CONTACT } from "./contact-form";
import { WeekPicker } from "./week-picker";

const MAX_SERVICES = 5;
const STEPS = ["Servicios", "Profesional", "Día y hora", "Tus datos"];
const MESSAGES: Record<string, string> = {
  SLOT_TAKEN: "Esa hora se acaba de ocupar. Elige otra; tus datos siguen guardados.",
  CLOSED: "El salón ha cerrado esa hora. Elige otra; tus datos siguen guardados.",
  BOOKING_PAUSED: "El salón acaba de pausar las reservas online. Llámanos o escríbenos por WhatsApp.",
  TOO_MANY: "Este teléfono ya tiene varias citas pendientes. Llámanos para reservar otra.",
  INVALID_SERVICES: "Uno de los servicios ha cambiado. Recarga la página y vuelve a elegir.",
  INVALID: "Revisa los campos marcados.",
  SPAM: "No hemos podido verificar el envío. Espera unos minutos y vuelve a intentarlo, o llámanos.",
  NETWORK: "No se ha podido conectar. Comprueba tu conexión y vuelve a intentarlo.",
};

type Props = { catalogue: Catalogue; allergyNotice: string; turnstileSiteKey: string | null; today: string; lastDate: string };

function shiftDate(date: string, days: number): string {
  const day = new Date(`${date}T12:00:00Z`);
  day.setUTCDate(day.getUTCDate() + days);
  return day.toISOString().slice(0, 10);
}

export function BookingFlow({ catalogue, allergyNotice, turnstileSiteKey, today, lastDate }: Props) {
  const router = useRouter();
  const params = useSearchParams();
  const heading = useRef<HTMLHeadingElement>(null);
  const [selection, setSelection] = useState<Choice["selection"]>([]);
  const [staffId, setStaffId] = useState<string | null>(null);
  const [week, setWeek] = useState<Week | null>(null);
  const [start, setStart] = useState<number | null>(null);
  const [contact, setContact] = useState(EMPTY_CONTACT);
  const [waitlist, setWaiting] = useState<"no" | "form" | "done">("no");
  const [dates, setDates] = useState({ fromDate: today, toDate: shiftDate(today, 14) < lastDate ? shiftDate(today, 14) : lastDate });
  const [message, setMessage] = useState<string | null>(null);
  const [errors, setErrors] = useState<ContactErrors>({});
  const [pending, startTransition] = useTransition();

  // The step lives in the URL so the browser's back button works. After a reload
  // the choices are gone, so it falls back to the last step that still makes sense.
  // Choosing somebody else clears the calendar, so step 2 leads to a new search.
  const reachable = selection.length === 0 ? 1 : week === null ? 2 : start === null ? 3 : 4;
  const step = Math.min(Math.max(Number(params.get("paso")) || 1, 1), reachable);
  const waiting = waitlist === "form" && step !== 3 ? "no" : waitlist; // left with the back button
  const view = `${step}-${waiting}`;
  const firstView = useRef(view);
  useEffect(() => {
    if (firstView.current === view) return;
    firstView.current = "";
    heading.current?.focus();
    window.scrollTo({ top: 0 });
  }, [view]);

  const all = catalogue.categories.flatMap((c) => c.services);
  const chosen = selection.flatMap(({ serviceId, extraIds }) => {
    const service = all.find((s) => s.id === serviceId);
    return service ? [{ service, extras: service.extras.filter((e) => extraIds.includes(e.id)) }] : [];
  });
  const minutes = chosen.reduce((sum, c) => sum + c.service.durationMin + c.extras.reduce((s, e) => s + e.extraMin, 0), 0);
  const cents = chosen.reduce((sum, c) => sum + c.service.priceCents + c.extras.reduce((s, e) => s + e.priceCents, 0), 0);
  const price = formatPrice(cents, chosen.some((c) => c.service.priceIsFrom));
  const team = catalogue.staff.filter((s) => selection.every(({ serviceId }) => s.serviceIds.includes(serviceId)));
  const staffName = catalogue.staff.find((s) => s.id === staffId)?.name ?? "Sin preferencia";
  const empty = week !== null && week.days.every((d) => d.starts.length === 0);

  function goTo(next: number) {
    setMessage(null);
    window.history.pushState(null, "", `?paso=${next}`);
  }
  function changeSelection(next: Choice["selection"]) {
    setSelection(next);
    setStaffId(null);
    setWeek(null);
    setStart(null);
  }
  function toggleExtra(serviceId: string, extraId: string) {
    changeSelection(selection.map((s) => s.serviceId !== serviceId ? s : {
      ...s, extraIds: s.extraIds.includes(extraId) ? s.extraIds.filter((e) => e !== extraId) : [...s.extraIds, extraId],
    }));
  }
  async function loadWeek(from: string | null): Promise<boolean> {
    const result = await getWeek({ selection, staffId, from }).catch(() => undefined);
    if (result) setWeek(result);
    else setMessage(result === null ? "INVALID_SERVICES" : "NETWORK");
    return Boolean(result);
  }
  function openCalendar() {
    startTransition(async () => {
      setStart(null);
      setWaiting("no");
      if (await loadWeek(null)) goTo(3);
    });
  }

  function send(data: ContactSubmit) {
    startTransition(async () => {
      setMessage(null);
      setErrors({});
      const base = { ...data, selection, staffId };
      const result = await (waiting === "form" ? submitWaitlist({ ...base, ...dates }) : submitBooking({ ...base, start: start! }))
        .catch(() => ({ ok: false as const, code: "NETWORK", errors: undefined }));
      if (result.ok) {
        if ("token" in result) router.push(`/cita/${result.token}?nueva=1`);
        else setWaiting("done");
        return;
      }
      setErrors(result.errors ?? {});
      if (result.code === "SLOT_TAKEN" || result.code === "CLOSED") {
        setStart(null);
        await loadWeek(week?.from ?? null);
        window.history.replaceState(null, "", "?paso=3");
      }
      setMessage(result.code);
      // The Turnstile answer is single use.
      (window as { turnstile?: { reset: () => void } }).turnstile?.reset();
    });
  }

  const alert = message && <p role="alert" className="mt-6 border-l-4 border-destructive bg-card p-4">{MESSAGES[message]}</p>;
  const title = "text-4xl outline-none";
  const row = "flex cursor-pointer items-start gap-4 px-4 py-4 has-checked:bg-secondary has-focus-visible:outline-2 has-disabled:cursor-not-allowed has-disabled:opacity-60";
  const contactForm = { value: contact, onChange: setContact, onSubmit: send, errors, pending, turnstileSiteKey };

  if (waiting === "done") {
    return (
      <section className="mx-auto w-full max-w-2xl px-5 py-12">
        <h1 ref={heading} tabIndex={-1} className={title}>Te hemos apuntado</h1>
        <p className="mt-4 text-lg">Si queda un hueco entre esas fechas, el salón te llamará. Esto todavía no es una cita.</p>
      </section>
    );
  }

  return (
    <div className="mx-auto w-full max-w-2xl px-5 py-10">
      <p className="text-sm text-muted-foreground">Paso {step} de {STEPS.length}: {STEPS[step - 1]}</p>

      {step === 1 && (
        <section className="mt-2">
          <h1 ref={heading} tabIndex={-1} className={title}>¿Qué te hacemos?</h1>
          <p className="mt-2">Puedes combinar hasta {MAX_SERVICES} servicios. Los haremos en el orden en que los elijas.</p>
          {catalogue.categories.map((category) => (
            <fieldset key={category.id} className="mt-8">
              <legend className="font-heading text-2xl">{category.name}</legend>
              <div className="mt-3 divide-y rounded border bg-card">
                {category.services.map((service) => {
                  const picked = selection.find((s) => s.serviceId === service.id);
                  return (
                    <div key={service.id}>
                      <label className={row}>
                        <input
                          type="checkbox" checked={Boolean(picked)} disabled={!picked && selection.length >= MAX_SERVICES}
                          className="mt-1 size-5 shrink-0 accent-primary outline-none"
                          onChange={() => changeSelection(picked
                            ? selection.filter((s) => s !== picked)
                            : [...selection, { serviceId: service.id, extraIds: [] }])}
                        />
                        <span className="flex-1">
                          <span className="font-medium">{service.name}</span>
                          <span className="block text-sm text-muted-foreground">{service.description}</span>
                        </span>
                        <span className="shrink-0 text-right">
                          {formatPrice(service.priceCents, service.priceIsFrom)}
                          <span className="block text-sm text-muted-foreground">{formatDuration(service.durationMin)}</span>
                        </span>
                      </label>
                      {picked && service.extras.map((extra) => (
                        <label key={extra.id} className={`${row} border-t pl-13`}>
                          <input type="checkbox" checked={picked.extraIds.includes(extra.id)} onChange={() => toggleExtra(service.id, extra.id)} className="mt-0.5 size-5 shrink-0 accent-primary outline-none" />
                          <span className="flex-1">{extra.name}</span>
                          <span className="text-sm">+{formatPrice(extra.priceCents)}{extra.extraMin > 0 && `, +${formatDuration(extra.extraMin)}`}</span>
                        </label>
                      ))}
                    </div>
                  );
                })}
              </div>
            </fieldset>
          ))}
          {chosen.some((c) => c.service.allergyNotice) && (
            <p role="note" className="mt-6 border-l-4 border-accent bg-card p-4">{allergyNotice}</p>
          )}
        </section>
      )}

      {step === 2 && (
        <section className="mt-2">
          <h1 ref={heading} tabIndex={-1} className={title}>¿Con quién?</h1>
          {team.length === 0 ? (
            <p className="mt-4">Nadie del equipo hace todos esos servicios en la misma cita. Vuelve atrás y quita alguno, o llámanos.</p>
          ) : (
            <fieldset className="mt-6">
              <legend className="sr-only">Profesional</legend>
              <div className="divide-y rounded border bg-card">
                {[{ id: null, name: "Sin preferencia" }, ...team].map(({ id, name }) => (
                  <label key={id ?? "any"} className={row}>
                    <input type="radio" name="staff" checked={staffId === id} onChange={() => { setStaffId(id); setWeek(null); setStart(null); }} className="mt-0.5 size-5 shrink-0 accent-primary outline-none" />
                    <span>
                      <span className="font-medium">{name}</span>
                      {id === null && <span className="block text-sm text-muted-foreground">Verás más horas disponibles.</span>}
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
          )}
          {alert}
        </section>
      )}

      {step === 3 && week && (
        <section className="mt-2">
          <h1 ref={heading} tabIndex={-1} className={title}>{waiting === "form" ? "Lista de espera" : "¿Cuándo?"}</h1>
          {alert}
          {waiting === "form" ? (
            <div className="mt-4">
              <p className="mb-6">Dinos entre qué fechas te va bien y te llamaremos si queda un hueco.</p>
              <ContactForm {...contactForm} submitLabel="Apuntarme">
                <div className="grid grid-cols-2 gap-4">
                  {([["fromDate", "Desde"], ["toDate", "Hasta"]] as const).map(([key, label]) => (
                    <label key={key} className="font-medium">
                      {label}
                      <input
                        type="date" required value={dates[key]} min={key === "toDate" ? dates.fromDate : today} max={lastDate}
                        onChange={(e) => {
                          const next = { ...dates, [key]: e.target.value };
                          setDates(next.toDate < next.fromDate ? { ...next, toDate: next.fromDate } : next);
                        }}
                        className="mt-1.5 block h-12 w-full rounded border border-input bg-card px-2.5 font-normal"
                      />
                    </label>
                  ))}
                </div>
              </ContactForm>
              <Button type="button" variant="link" className="mt-4 h-11 px-0 text-base underline" onClick={() => { setMessage(null); setErrors({}); setWaiting("no"); }}>Volver al calendario</Button>
            </div>
          ) : (
            <div className="mt-6">
              <WeekPicker week={week} loading={pending} selected={start} onSelect={setStart} onNavigate={(days) => startTransition(async () => { setMessage(null); setStart(null); await loadWeek(shiftDate(week.from, days)); })} />
              <div className={empty ? "mt-4" : "mt-10 border-t pt-6"}>
                <p>¿No encuentras la hora que quieres?</p>
                <Button type="button" variant="link" className="h-11 px-0 text-base underline" onClick={() => { setMessage(null); setWaiting("form"); }}>Apuntarme a la lista de espera</Button>
              </div>
            </div>
          )}
        </section>
      )}

      {step === 4 && start !== null && (
        <section className="mt-2">
          <h1 ref={heading} tabIndex={-1} className={title}>Tus datos</h1>
          <dl className="mt-6 grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 rounded border bg-card p-4">
            <dt className="text-muted-foreground">Cuándo</dt>
            <dd>{formatLongDate(start)}, {formatTime(start)}</dd>
            <dt className="text-muted-foreground">Servicios</dt>
            <dd>{chosen.map((c) => [c.service.name, ...c.extras.map((e) => e.name.toLowerCase())].join(", ")).join(" + ")}</dd>
            <dt className="text-muted-foreground">Con</dt>
            <dd>{staffName}</dd>
            <dt className="text-muted-foreground">Total</dt>
            <dd>{price}, {formatDuration(minutes)}</dd>
          </dl>
          {alert}
          <div className="mt-8"><ContactForm {...contactForm} submitLabel="Confirmar reserva" /></div>
        </section>
      )}

      {waiting === "no" && (
        <div className="sticky bottom-0 -mx-5 mt-10 flex min-h-20 items-center justify-between gap-4 border-t bg-background px-5 py-4">
          {step > 1 ? (
            <Button type="button" size="touch" variant="outline" onClick={() => goTo(step - 1)}>Atrás</Button>
          ) : (
            <p aria-live="polite">{chosen.length === 0 ? "Elige al menos un servicio" : <><span className="font-medium">{price}</span><span className="block text-sm text-muted-foreground">{formatDuration(minutes)}</span></>}</p>
          )}
          {step === 1 && <Button type="button" size="touch" disabled={chosen.length === 0} onClick={() => goTo(2)}>Continuar</Button>}
          {step === 2 && <Button type="button" size="touch" disabled={team.length === 0 || pending} onClick={openCalendar}>{pending ? "Buscando huecos…" : "Ver horas"}</Button>}
          {step === 3 && <Button type="button" size="touch" disabled={start === null || pending} onClick={() => goTo(4)}>{start === null ? "Elige una hora" : `Continuar, ${formatTime(start)}`}</Button>}
        </div>
      )}
    </div>
  );
}

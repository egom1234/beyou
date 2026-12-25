import type { Metadata } from "next";
import { BookingFlow } from "@/components/booking/booking-flow";
import { Button } from "@/components/ui/button";
import { getDb, getEnv } from "@/db/client";
import { loadCatalogue } from "@/lib/booking/catalogue";
import { addDays, localDate } from "@/lib/booking/time";
import { getSettings } from "@/lib/settings";

export const metadata: Metadata = { title: "Reservar cita", description: "Reserva tu cita online en Be you., peluquería en Parets del Vallès." };

export default async function BookingPage() {
  const db = await getDb();
  const [catalogue, rules, business, env] = await Promise.all([
    loadCatalogue(db), getSettings(db, "booking"), getSettings(db, "business"), getEnv(),
  ]);
  if (rules.paused || catalogue.categories.length === 0) {
    return (
      <section className="mx-auto w-full max-w-2xl px-5 py-16">
        <h1 className="text-4xl">Ahora no aceptamos reservas online</h1>
        <p className="mt-4 text-lg">Llámanos o escríbenos por WhatsApp y te buscamos hora.</p>
        <div className="mt-8 flex flex-wrap gap-3">
          <Button asChild size="touch"><a href={`https://wa.me/${business.whatsapp}`}>Escribir por WhatsApp</a></Button>
          <Button asChild size="touch" variant="outline"><a href={`tel:${business.phone}`}>Llamar</a></Button>
        </div>
      </section>
    );
  }
  const today = localDate(new Date().getTime());
  return (
    <BookingFlow
      catalogue={catalogue}
      allergyNotice={rules.allergyNotice}
      turnstileSiteKey={env.TURNSTILE_SITE_KEY ?? null}
      today={today}
      lastDate={addDays(today, rules.maxAdvanceDays)}
    />
  );
}

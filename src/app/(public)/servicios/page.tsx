import type { Metadata } from "next";
import { BookingPrompt, PageHeader, Shell } from "@/components/site/page";
import { getDb } from "@/db/client";
import { loadCatalogue } from "@/lib/booking/catalogue";
import { formatDuration, formatPrice } from "@/lib/booking/format";
import { getSettings } from "@/lib/settings";

export const metadata: Metadata = {
  title: "Servicios y precios", description: "Cortes, color, tratamientos y barba en Be you., peluquería en Parets del Vallès. Consulta precios y duración.",
  alternates: { canonical: "/servicios" },
};

export default async function ServicesPage() {
  const db = await getDb();
  const [{ categories }, rules] = await Promise.all([loadCatalogue(db), getSettings(db, "booking")]);
  return (
    <Shell>
      <PageHeader title="Servicios y precios">Puedes combinar varios en una misma cita. La duración es aproximada.</PageHeader>
      <div className="space-y-14">
        {categories.map((c) => (
          <section key={c.id} className="grid gap-x-10 gap-y-4 md:grid-cols-[14rem_1fr]">
            <h2 className="text-3xl">{c.name}</h2>
            <ul className="divide-y border-y">
              {c.services.map((s) => (
                <li key={s.id} className="grid grid-cols-[1fr_auto] gap-x-6 py-4">
                  <h3 className="font-sans text-lg font-medium">{s.name}</h3>
                  <p className="text-right text-lg">{formatPrice(s.priceCents, s.priceIsFrom)}</p>
                  <p className="text-muted-foreground">{s.description}</p>
                  <p className="text-right text-muted-foreground">{formatDuration(s.durationMin)}</p>
                  {s.extras.map((e) => <p key={e.id} className="col-span-2 mt-1 text-sm text-muted-foreground">{e.name}: {formatPrice(e.priceCents)} más{e.extraMin > 0 && ` y ${formatDuration(e.extraMin)} más`}</p>)}
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      {categories.some((c) => c.services.some((s) => s.allergyNotice)) && <p className="mt-12 max-w-2xl border-l-4 border-accent pl-4">{rules.allergyNotice}</p>}
      <BookingPrompt />
    </Shell>
  );
}

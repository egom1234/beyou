import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/site/logo";
import { Photos } from "@/components/site/photos";
import { Button } from "@/components/ui/button";
import { getDb } from "@/db/client";
import { loadCatalogue } from "@/lib/booking/catalogue";
import { formatPrice } from "@/lib/booking/format";
import { describeRanges, groupHours, openOn, today } from "@/lib/hours";
import { loadSchedule, loadSite, structuredData } from "@/lib/site";

export const metadata: Metadata = { alternates: { canonical: "/" } };

export default async function HomePage() {
  const [site, schedule, catalogue] = await Promise.all([loadSite(), loadSchedule(), getDb().then((db) => loadCatalogue(db))]);
  const { photos, business, directionsUrl } = site;
  const link = "inline-block py-2 underline underline-offset-4";
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData(site, schedule)).replaceAll("<", "\\u003c") }} />
      <section className="mx-auto w-full max-w-5xl px-5 pt-16 pb-16 sm:pt-28 sm:pb-24">
        <h1>
          <Logo className="h-auto w-full max-w-3xl" />
          <span className="sr-only">, peluquería en {business.city}</span>
        </h1>
        <div className="mt-10 flex flex-wrap items-end justify-between gap-8 sm:mt-14">
          <div>
            <p className="max-w-md text-lg">Peluquería en {business.city}. Elige servicio, profesional y hora, y reserva sin crear una cuenta.</p>
            <Button asChild size="touch" className="mt-8"><Link href="/reservar">Reservar cita</Link></Button>
          </div>
          <p>Hoy: {describeRanges(openOn(schedule, today())).toLowerCase()}</p>
        </div>
      </section>

      {catalogue.categories.length > 0 && (
        <section className="border-t bg-card">
          <div className="mx-auto w-full max-w-5xl px-5 py-16">
            <h2 className="text-4xl">Servicios</h2>
            <ul className="mt-8 divide-y border-y">
              {catalogue.categories.map((c) => (
                <li key={c.id} className="grid gap-x-8 gap-y-1 py-5 sm:grid-cols-[14rem_1fr_auto] sm:items-baseline">
                  <h3 className="text-2xl">{c.name}</h3>
                  <p>{c.services.length === 1 ? c.services[0]!.description : c.services.map((s) => s.name).join(", ")}</p>
                  <p className="text-muted-foreground">{formatPrice(Math.min(...c.services.map((s) => s.priceCents)), c.services.length > 1 || c.services[0]!.priceIsFrom)}</p>
                </li>
              ))}
            </ul>
            <p className="mt-6"><Link href="/servicios" className={link}>Ver todos los precios</Link></p>
          </div>
        </section>
      )}

      {photos.length > 0 && (
        <section className="mx-auto w-full max-w-5xl border-t px-5 py-16">
          <h2 className="mb-8 text-4xl">Trabajos</h2>
          <Photos photos={photos.slice(0, 6)} />
          {photos.length > 6 && <p className="mt-4"><Link href="/galeria" className={link}>Ver toda la galería</Link></p>}
        </section>
      )}

      <section className="border-t">
        <div className="mx-auto flex w-full max-w-5xl flex-wrap items-end justify-between gap-6 px-5 py-16">
          <div>
            <h2 className="text-4xl">Bodas y eventos</h2>
            <p className="mt-4 max-w-md text-lg">Bodas, ceremonias, comuniones y otras celebraciones. Cuéntanos la fecha y cuántas personas sois.</p>
          </div>
          <Button asChild size="touch" variant="outline"><Link href="/eventos">Contarnos tu evento</Link></Button>
        </div>
      </section>

      <section className="border-t">
        <div className="mx-auto grid w-full max-w-5xl gap-10 px-5 py-16 sm:grid-cols-2">
          <div>
            <h2 className="text-4xl">Dónde estamos</h2>
            <address className="mt-6 text-lg leading-relaxed not-italic">{business.street}<br />{business.postalCode} {business.city}</address>
            <p className="mt-3 flex gap-6"><a href={directionsUrl} className={link}>Cómo llegar</a><Link href="/contacto" className={link}>Contacto</Link></p>
          </div>
          <div>
            <h2 className="text-4xl">Horario</h2>
            <dl className="mt-6 grid grid-cols-[auto_1fr] gap-x-8 gap-y-2">
              {groupHours(schedule.hours).map((g) => <div key={g.days} className="contents"><dt>{g.days}</dt><dd>{g.times}</dd></div>)}
            </dl>
          </div>
        </div>
      </section>
    </>
  );
}

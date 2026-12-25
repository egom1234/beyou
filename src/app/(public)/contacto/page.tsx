import type { Metadata } from "next";
import Link from "next/link";
import { SalonMap } from "@/components/site/map";
import { PageHeader, Shell } from "@/components/site/page";
import { Button } from "@/components/ui/button";
import { formatPhone } from "@/lib/booking/format";
import { groupHours, today, unusualDays } from "@/lib/hours";
import { loadSchedule, loadSite, structuredData } from "@/lib/site";

export const metadata: Metadata = {
  title: "Contacto y horario", description: "Dirección, horario, teléfono y WhatsApp de Be you., peluquería en Parets del Vallès.", alternates: { canonical: "/contacto" },
};

export default async function ContactPage() {
  const [site, schedule] = await Promise.all([loadSite(), loadSchedule()]);
  const { business, links, address, directionsUrl } = site;
  const special = unusualDays(schedule, today(), 45);
  return (
    <Shell>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData(site, schedule)).replaceAll("<", "\\u003c") }} />
      <PageHeader title="Contacto" />
      <div className="grid gap-12 md:grid-cols-2">
        <section>
          <h2 className="text-3xl">Habla con nosotros</h2>
          <ul className="mt-5 divide-y border-y [&_a]:flex [&_a]:justify-between [&_a]:gap-4 [&_a]:py-4 [&_a]:underline-offset-4 [&_a]:hover:underline">
            <li><a href={links.phone}><span>Llamar</span><span>{formatPhone(business.phone)}</span></a></li>
            <li><a href={links.whatsapp}><span>WhatsApp</span><span>{formatPhone(business.phone)}</span></a></li>
            <li><a href={links.instagram}><span>Instagram</span><span>@{business.instagram}</span></a></li>
            {business.email && <li><a href={`mailto:${business.email}`}><span>Email</span><span>{business.email}</span></a></li>}
          </ul>
        </section>
        <section>
          <h2 className="text-3xl">Horario</h2>
          <dl className="mt-5 divide-y border-y">
            {groupHours(schedule.hours).map((g) => <div key={g.days} className="flex justify-between gap-4 py-4"><dt>{g.days}</dt><dd>{g.times}</dd></div>)}
          </dl>
          {special.length > 0 && (
            <>
              <h3 className="mt-8 text-2xl">Próximos cambios</h3>
              <ul className="mt-3 space-y-2">
                {special.map((d) => <li key={d.date}><span className="inline-block first-letter:uppercase">{d.day}</span>: {d.times.toLowerCase()}{d.reason && ` (${d.reason})`}</li>)}
              </ul>
            </>
          )}
        </section>
      </div>
      <section className="mt-16 flex flex-wrap items-center justify-between gap-5 border-y py-8">
        <div>
          <h2 className="text-3xl">Bodas y eventos</h2>
          <p className="mt-2">Bodas, ceremonias, comuniones y otras celebraciones.</p>
        </div>
        <Button asChild size="touch" variant="outline"><Link href="/eventos">Contarnos tu evento</Link></Button>
      </section>
      <section className="mt-16">
        <h2 className="text-3xl">Cómo llegar</h2>
        <address className="mt-4 text-lg not-italic">{address}</address>
        <Button asChild size="touch" className="mt-5 mb-8"><a href={directionsUrl}>Abrir en Google Maps</a></Button>
        <SalonMap place={`${business.name} ${address}`} />
      </section>
    </Shell>
  );
}

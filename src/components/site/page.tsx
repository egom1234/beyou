import Link from "next/link";
import { Button } from "@/components/ui/button";
import { formatPhone } from "@/lib/booking/format";
import type { Site } from "@/lib/site";

export function PageHeader({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <header className="pt-14 pb-10 sm:pt-20">
      <h1 className="text-5xl sm:text-6xl">{title}</h1>
      {children && <p className="mt-5 max-w-xl text-lg">{children}</p>}
    </header>
  );
}
export const Shell = ({ children }: { children: React.ReactNode }) => <div className="mx-auto w-full max-w-5xl px-5 pb-20">{children}</div>;

export function BookingPrompt() {
  return (
    <section className="mt-16 flex flex-wrap items-center justify-between gap-5 border-t pt-8">
      <h2 className="text-3xl">¿Buscas hora?</h2>
      <Button asChild size="touch"><Link href="/reservar">Reservar cita</Link></Button>
    </section>
  );
}

export function LegalPage({ title, site, children }: { title: string; site: Site; children: React.ReactNode }) {
  return (
    <article className="mx-auto w-full max-w-2xl space-y-4 px-5 py-14 leading-relaxed [&_a]:underline [&_a]:underline-offset-4 [&_h2]:pt-6 [&_h2]:text-2xl">
      <h1 className="text-4xl">{title}</h1>
      {!site.site.published && <p role="note" className="border-l-4 border-accent bg-card p-4">Plantilla pendiente de revisión legal.</p>}
      {children}
    </article>
  );
}
/** Legal identity of the salon. Missing details stay visibly pending. */
export function Holder({ site: { business, site, address } }: { site: Site }) {
  return (
    <ul>
      <li>Titular: {site.legalName || "[pendiente]"}</li>
      <li>NIF: {site.taxId || "[pendiente]"}</li>
      <li>Domicilio: {address} ({business.province})</li>
      <li>Teléfono: <a href={`tel:${business.phone}`}>{formatPhone(business.phone)}</a></li>
      <li>Email: {business.email ? <a href={`mailto:${business.email}`}>{business.email}</a> : "[pendiente]"}</li>
    </ul>
  );
}

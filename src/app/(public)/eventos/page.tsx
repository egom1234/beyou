import type { Metadata } from "next";
import { EventForm } from "@/components/booking/event-form";
import { PageHeader, Shell } from "@/components/site/page";
import { getEnv } from "@/db/client";
import { formatPhone } from "@/lib/booking/format";
import { today } from "@/lib/hours";
import { loadSite } from "@/lib/site";

export const metadata: Metadata = {
  title: "Bodas y eventos", description: "Peluquería para bodas, ceremonias, comuniones y otros eventos en Parets del Vallès. Cuéntanos el tuyo y te llamamos.", alternates: { canonical: "/eventos" },
};

export default async function EventsPage() {
  const [{ business, links }, env] = await Promise.all([loadSite(), getEnv()]);
  const whatsapp = `${links.whatsapp}?text=${encodeURIComponent("Hola, os escribo por un evento.")}`;
  return (
    <Shell>
      <PageHeader title="Bodas y eventos">Bodas, ceremonias, comuniones y otras celebraciones. Cuéntanos la tuya y te llamaremos para concretar los detalles y el precio.</PageHeader>
      <div className="grid gap-x-16 gap-y-12 md:grid-cols-[1fr_16rem]">
        <EventForm today={today()} turnstileSiteKey={env.TURNSTILE_SITE_KEY ?? null} />
        <aside>
          <h2 className="text-2xl">¿Prefieres hablar?</h2>
          <ul className="mt-4 divide-y border-y [&_a]:block [&_a]:py-4 [&_a]:underline-offset-4 [&_a]:hover:underline">
            <li><a href={whatsapp}>Escribir por WhatsApp</a></li>
            <li><a href={links.phone}>Llamar al {formatPhone(business.phone)}</a></li>
          </ul>
        </aside>
      </div>
    </Shell>
  );
}

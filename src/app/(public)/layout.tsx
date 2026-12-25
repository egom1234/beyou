import Link from "next/link";
import { connection } from "next/server";
import { Logo } from "@/components/site/logo";
import { Button } from "@/components/ui/button";
import { getDb } from "@/db/client";
import { getSettings } from "@/lib/settings";

export default async function PublicLayout({ children }: LayoutProps<"/">) {
  await connection(); // business data is edited from the panel
  const business = await getSettings(await getDb(), "business");
  return (
    <div className="flex min-h-dvh flex-col">
      <a href="#contenido" className="sr-only z-50 bg-primary px-4 py-3 text-primary-foreground focus:not-sr-only focus:absolute">
        Saltar al contenido
      </a>
      <header className="border-b">
        <div className="mx-auto flex h-20 max-w-5xl items-center justify-between px-5">
          <Link href="/" className="py-3"><Logo className="h-7 w-auto" /></Link>
          <Button asChild size="touch" className="h-11 px-5"><Link href="/reservar">Reservar</Link></Button>
        </div>
      </header>
      <main id="contenido" tabIndex={-1} className="flex flex-1 flex-col outline-none">{children}</main>
      <footer className="border-t">
        <div className="mx-auto flex max-w-5xl flex-wrap justify-between gap-x-10 gap-y-6 px-5 py-10 text-sm">
          <address className="leading-relaxed not-italic">
            {business.street}<br />{business.postalCode} {business.city} ({business.province})
          </address>
          <nav aria-label="Contacto" className="-my-2 flex flex-wrap gap-x-6 underline-offset-4 [&_a]:py-2 [&_a]:hover:underline">
            <a href={`tel:${business.phone}`}>Llamar</a>
            <a href={`https://wa.me/${business.whatsapp}`}>WhatsApp</a>
            <a href={`https://www.instagram.com/${business.instagram}`}>Instagram</a>
            <Link href="/privacidad">Privacidad</Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}

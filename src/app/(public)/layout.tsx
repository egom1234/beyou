import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Logo } from "@/components/site/logo";
import { SiteNav } from "@/components/site/site-nav";
import { Button } from "@/components/ui/button";
import { loadSite } from "@/lib/site";

export async function generateMetadata(): Promise<Metadata> {
  await connection();
  const { url, business, site } = await loadSite();
  return {
    metadataBase: new URL(url),
    openGraph: { type: "website", siteName: business.name, locale: "es_ES" },
    twitter: { card: "summary_large_image" },
    ...(site.published ? {} : { robots: { index: false } }),
  };
}

export default async function PublicLayout({ children }: LayoutProps<"/">) {
  await connection(); // business data is edited from the panel
  const { business, site, team, photos, links } = await loadSite();
  const nav = [
    { href: "/servicios", label: "Servicios" },
    ...(team.length ? [{ href: "/equipo", label: "Equipo" }] : []),
    ...(photos.length ? [{ href: "/galeria", label: "Galería" }] : []),
    { href: "/eventos", label: "Eventos" },
    { href: "/contacto", label: "Contacto" },
  ];
  return (
    <div className="flex min-h-dvh flex-col">
      <a href="#contenido" className="sr-only z-50 bg-primary px-4 py-3 text-primary-foreground focus:not-sr-only focus:absolute">
        Saltar al contenido
      </a>
      {!site.published && <p role="note" className="bg-primary px-5 py-2 text-center text-sm text-primary-foreground">Web en preparación. Precios, horario y equipo son ejemplos.</p>}
      <header className="sticky top-0 z-30 border-b bg-background">
        <div className="mx-auto flex h-16 max-w-5xl items-center gap-x-3 px-5 md:h-20 md:gap-x-6 lg:gap-x-10">
          <Link href="/" className="mr-auto py-3"><Logo className="h-6 w-auto md:h-7" /></Link>
          <div className="max-md:order-last"><SiteNav links={nav} /></div>
          <Button asChild size="touch" className="h-11 px-5"><Link href="/reservar">Reservar</Link></Button>
        </div>
      </header>
      <main id="contenido" tabIndex={-1} className="flex flex-1 flex-col outline-none">{children}</main>
      <footer className="border-t">
        <div className="mx-auto grid max-w-5xl gap-x-10 gap-y-6 px-5 py-10 text-sm underline-offset-4 sm:grid-cols-3 [&_a]:inline-block [&_a]:py-2 [&_a]:hover:underline">
          <address className="py-2 leading-relaxed not-italic">
            {business.street}<br />{business.postalCode} {business.city} ({business.province})
          </address>
          <nav aria-label="Contacto">
            <ul><li><a href={links.phone}>Llamar</a></li><li><a href={links.whatsapp}>WhatsApp</a></li><li><a href={links.instagram}>Instagram</a></li></ul>
          </nav>
          <nav aria-label="Legal">
            <ul><li><Link href="/aviso-legal">Aviso legal</Link></li><li><Link href="/privacidad">Privacidad</Link></li><li><Link href="/cookies">Cookies</Link></li></ul>
          </nav>
        </div>
      </footer>
    </div>
  );
}

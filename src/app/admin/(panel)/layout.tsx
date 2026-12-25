import type { Metadata } from "next";
import Link from "next/link";
import { Nav } from "@/components/panel/nav";
import { Logo } from "@/components/site/logo";
import { signOut } from "@/lib/auth";
import { requireActor } from "@/lib/auth/actor";
import { can, type Permission } from "@/lib/auth/permissions";

export const metadata: Metadata = { title: { default: "Panel", template: "%s | Panel Be you." }, robots: { index: false, follow: false } };

const LINKS: { href: string; label: string; needs: Permission }[] = [
  { href: "/admin", label: "Inicio", needs: "agenda:own" },
  { href: "/admin/calendario", label: "Calendario", needs: "agenda:own" },
  { href: "/admin/reservas", label: "Reservas", needs: "agenda:own" },
  { href: "/admin/lista-espera", label: "Lista de espera", needs: "agenda:all" },
  { href: "/admin/eventos", label: "Eventos", needs: "agenda:all" },
  { href: "/admin/cierres", label: "Abrir y cerrar", needs: "closures:manage" },
  { href: "/admin/clientes", label: "Clientes", needs: "customers:manage" },
  { href: "/admin/servicios", label: "Servicios", needs: "services:manage" },
  { href: "/admin/equipo", label: "Equipo", needs: "team:manage" },
  { href: "/admin/informes", label: "Informes", needs: "reports:view" },
  { href: "/admin/ajustes", label: "Ajustes", needs: "settings:manage" },
];

async function logout() {
  "use server";
  await signOut({ redirectTo: "/admin/login" });
}

export default async function PanelLayout({ children }: LayoutProps<"/admin">) {
  const actor = await requireActor();
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[14rem_1fr]">
      <a href="#contenido" className="sr-only z-50 bg-primary px-4 py-3 text-primary-foreground focus:not-sr-only focus:absolute">Saltar al contenido</a>
      <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b bg-background px-4 lg:h-dvh lg:flex-col lg:items-stretch lg:justify-start lg:overflow-y-auto lg:border-r lg:border-b-0 lg:p-5">
        <Link href="/admin" className="py-2 lg:mb-4"><Logo className="h-6 w-auto" /></Link>
        <Nav links={LINKS.filter((l) => can(actor.role, l.needs)).map(({ href, label }) => ({ href, label }))} />
        <div className="hidden border-t pt-4 text-sm lg:mt-auto lg:block">
          <Link href="/admin/cuenta" className="block py-1.5 underline-offset-4 hover:underline">{actor.name}</Link>
          <form action={logout}><button className="py-1.5 underline-offset-4 hover:underline">Cerrar sesión</button></form>
        </div>
      </header>
      <main id="contenido" tabIndex={-1} className="min-w-0 px-4 py-6 outline-none sm:px-8 sm:py-8">
        {children}
        <div className="mt-12 flex gap-6 border-t pt-4 text-sm lg:hidden">
          <Link href="/admin/cuenta" className="py-2 underline underline-offset-4">Mi cuenta</Link>
          <form action={logout}><button className="py-2 underline underline-offset-4">Cerrar sesión</button></form>
        </div>
      </main>
    </div>
  );
}

"use client";

import { Menu } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

export type NavLink = { href: string; label: string };

export function Nav({ links }: { links: NavLink[] }) {
  const path = usePathname();
  const list = (
    <ul className="space-y-1">
      {links.map(({ href, label }) => {
        const current = href === "/admin" ? path === href : path === href || path.startsWith(`${href}/`);
        return (
          <li key={href}>
            <Link href={href} aria-current={current ? "page" : undefined} className="block rounded px-3 py-2.5 hover:bg-secondary aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground">
              {label}
            </Link>
          </li>
        );
      })}
    </ul>
  );
  return (
    <>
      <nav aria-label="Panel" className="hidden lg:block">{list}</nav>
      {/* The key closes the menu after navigating. */}
      <details key={path} className="lg:hidden">
        <summary className="flex size-11 cursor-pointer list-none items-center justify-center rounded border [&::-webkit-details-marker]:hidden">
          <Menu aria-hidden /><span className="sr-only">Menú</span>
        </summary>
        <nav aria-label="Panel" className="absolute inset-x-0 top-16 z-40 border-b bg-card p-3 shadow-lg">{list}</nav>
      </details>
    </>
  );
}

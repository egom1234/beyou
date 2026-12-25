"use client";

import { Menu } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

export function SiteNav({ links }: { links: { href: string; label: string }[] }) {
  const path = usePathname();
  const items = links.map(({ href, label }) => (
    <li key={href}>
      <Link href={href} aria-current={path === href ? "page" : undefined} className="block py-3 underline-offset-8 hover:underline aria-[current=page]:underline max-md:text-xl">{label}</Link>
    </li>
  ));
  return (
    <>
      <nav aria-label="Principal" className="hidden md:block"><ul className="flex gap-5 lg:gap-8">{items}</ul></nav>
      {/* The key closes the menu after navigating. */}
      <details key={path} className="md:hidden">
        <summary className="flex size-11 cursor-pointer list-none items-center justify-center [&::-webkit-details-marker]:hidden">
          <Menu aria-hidden /><span className="sr-only">Menú</span>
        </summary>
        <nav aria-label="Principal" className="absolute inset-x-0 top-full border-y bg-background px-5 py-3 shadow-lg"><ul className="divide-y">{items}</ul></nav>
      </details>
    </>
  );
}

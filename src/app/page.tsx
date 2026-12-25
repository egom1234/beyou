import { connection } from "next/server";
import { getDb } from "@/db/client";
import { getSettings } from "@/lib/settings";

export default async function HomePage() {
  await connection(); // business data is edited from the panel
  const business = await getSettings(await getDb(), "business");
  return (
    <main className="mx-auto flex min-h-dvh max-w-3xl flex-col justify-center px-6 py-12">
      <h1 className="font-serif text-6xl">{business.name}</h1>
      <address className="mt-6 not-italic">
        {business.street}, {business.postalCode} {business.city} ({business.province})
      </address>
      <nav aria-label="Contacto" className="mt-6 flex flex-wrap gap-6 underline underline-offset-4">
        <a href={`tel:${business.phone}`}>Llamar</a>
        <a href={`https://wa.me/${business.whatsapp}`}>WhatsApp</a>
        <a href={`https://www.instagram.com/${business.instagram}`}>Instagram</a>
      </nav>
    </main>
  );
}

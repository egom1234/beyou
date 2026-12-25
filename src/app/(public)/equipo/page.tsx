import type { Metadata } from "next";
import Image from "next/image";
import { notFound } from "next/navigation";
import { BookingPrompt, PageHeader, Shell } from "@/components/site/page";
import { loadSite } from "@/lib/site";

export const metadata: Metadata = {
  title: "Equipo", description: "Conoce al equipo de Be you., peluquería en Parets del Vallès.", alternates: { canonical: "/equipo" },
};

export default async function TeamPage() {
  const { team } = await loadSite();
  if (!team.length) notFound();
  return (
    <Shell>
      <PageHeader title="Equipo">Elige con quién quieres tu cita al reservar.</PageHeader>
      <ul className="grid gap-x-8 gap-y-12 sm:grid-cols-2 lg:grid-cols-3">
        {team.map((p) => (
          <li key={p.id}>
            {p.imageId && <Image src={`/imagenes/${p.imageId}`} alt="" width={600} height={750} unoptimized className="mb-4 aspect-4/5 w-full object-cover" />}
            <h2 className="text-3xl">{p.name}</h2>
            {p.bio && <p className="mt-2 whitespace-pre-line">{p.bio}</p>}
            {!p.onlineBookable && <p className="mt-2 text-muted-foreground">Cita por teléfono o WhatsApp.</p>}
          </li>
        ))}
      </ul>
      <BookingPrompt />
    </Shell>
  );
}

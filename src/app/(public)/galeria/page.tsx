import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BookingPrompt, PageHeader, Shell } from "@/components/site/page";
import { Photos } from "@/components/site/photos";
import { loadSite } from "@/lib/site";

export const metadata: Metadata = {
  title: "Galería", description: "Trabajos de Be you., peluquería en Parets del Vallès.", alternates: { canonical: "/galeria" },
};

export default async function GalleryPage() {
  const { photos } = await loadSite();
  if (!photos.length) notFound();
  return <Shell><PageHeader title="Galería" /><Photos photos={photos} /><BookingPrompt /></Shell>;
}

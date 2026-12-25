import type { MetadataRoute } from "next";
import { connection } from "next/server";
import { loadSite } from "@/lib/site";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  await connection();
  const { url, site, team, photos } = await loadSite();
  if (!site.published) return [];
  return ["", "/servicios", ...(team.length ? ["/equipo"] : []), ...(photos.length ? ["/galeria"] : []), "/eventos", "/contacto", "/reservar"].map((path) => ({ url: `${url}${path}` }));
}

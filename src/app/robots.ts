import type { MetadataRoute } from "next";
import { connection } from "next/server";
import { loadSite } from "@/lib/site";

/** Drafts stay crawlable on purpose: search engines must be able to read their "noindex". */
export default async function robots(): Promise<MetadataRoute.Robots> {
  await connection();
  const { url, site } = await loadSite();
  return { rules: { userAgent: "*", disallow: ["/admin", "/api/"] }, ...(site.published ? { sitemap: `${url}/sitemap.xml` } : {}) };
}

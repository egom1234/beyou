import "server-only";
import { and, asc, eq, gt, gte } from "drizzle-orm";
import { cache } from "react";
import { getDb, getEnv } from "@/db/client";
import { holidays, images, salonHours, scheduleExceptions, staff } from "@/db/schema";
import { getSettings } from "./settings";
import { type Schedule, today } from "./hours";

/** What every public page needs. Read once per request. */
export const loadSite = cache(async () => {
  const [db, env] = await Promise.all([getDb(), getEnv()]);
  const [business, site, [people, photos]] = await Promise.all([
    getSettings(db, "business"), getSettings(db, "site"),
    db.batch([
      db.select({ id: staff.id, name: staff.name, bio: staff.bio, imageId: staff.imageId, provisional: staff.provisional, onlineBookable: staff.onlineBookable })
        .from(staff).where(eq(staff.active, true)).orderBy(asc(staff.sortOrder), asc(staff.id)),
      db.select().from(images).where(eq(images.inGallery, true)).orderBy(asc(images.sortOrder)),
    ]),
  ]);
  const address = `${business.street}, ${business.postalCode} ${business.city}`;
  return {
    url: env.SITE_URL.replace(/\/$/, ""), business, site, photos, address,
    // Made-up people are only shown while the site is a draft.
    team: people.filter((p) => !site.published || !p.provisional),
    directionsUrl: `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${business.name} ${address}`)}`,
    links: { phone: `tel:${business.phone}`, whatsapp: `https://wa.me/${business.whatsapp}`, instagram: `https://www.instagram.com/${business.instagram}` },
  };
});
export type Site = Awaited<ReturnType<typeof loadSite>>;

export const loadSchedule = cache(async (): Promise<Schedule> => {
  const db = await getDb();
  const [hours, closedDays, exceptions] = await db.batch([
    db.select({ weekday: salonHours.weekday, startMin: salonHours.startMin, endMin: salonHours.endMin }).from(salonHours),
    db.select({ date: holidays.date, name: holidays.name }).from(holidays).where(and(eq(holidays.closed, true), gte(holidays.date, today()))),
    db.select({ kind: scheduleExceptions.kind, staffId: scheduleExceptions.staffId, startAt: scheduleExceptions.startAt, endAt: scheduleExceptions.endAt })
      .from(scheduleExceptions).where(gt(scheduleExceptions.endAt, new Date())),
  ]);
  return { hours, holidays: closedDays, exceptions: exceptions.map((e) => ({ kind: e.kind, staffId: e.staffId, start: e.startAt.getTime(), end: e.endAt.getTime() })) };
});

const DAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
/** schema.org description of the salon for search engines. */
export function structuredData({ url, business, photos, links }: Site, { hours }: Schedule) {
  const clock = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
  return {
    "@context": "https://schema.org", "@type": "HairSalon", "@id": `${url}/#salon`, name: business.name, url, telephone: business.phone,
    ...(business.email ? { email: business.email } : {}),
    image: photos.length ? photos.slice(0, 3).map((p) => `${url}/imagenes/${p.id}`) : `${url}/logo-email.png`,
    address: {
      "@type": "PostalAddress", streetAddress: business.street, postalCode: business.postalCode, addressLocality: business.city,
      addressRegion: business.province, addressCountry: "ES",
    },
    openingHoursSpecification: hours.map((h) => ({
      "@type": "OpeningHoursSpecification", dayOfWeek: DAY_NAMES[h.weekday - 1], opens: clock(h.startMin), closes: h.endMin === 1440 ? "23:59" : clock(h.endMin),
    })),
    sameAs: [links.instagram],
    potentialAction: { "@type": "ReserveAction", target: `${url}/reservar` },
  };
}

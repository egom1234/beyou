import "server-only";
import { and, asc, eq } from "drizzle-orm";
import type { Db } from "@/db/client";
import { serviceCategories, serviceExtras, servicePhases, services, staff, staffServices } from "@/db/schema";

/**
 * Active services and stylists who take online bookings. The panel also gets the
 * stylists and services that are not offered online.
 */
export async function loadCatalogue(db: Db, { panel = false } = {}) {
  const [categories, serviceRows, phases, extras, staffRows, skills] = await db.batch([
    db.select().from(serviceCategories).orderBy(asc(serviceCategories.sortOrder)),
    db.select().from(services).where(eq(services.active, true)).orderBy(asc(services.sortOrder)),
    db.select().from(servicePhases),
    db.select().from(serviceExtras).where(eq(serviceExtras.active, true)),
    db.select().from(staff).where(and(eq(staff.active, true), panel ? undefined : eq(staff.onlineBookable, true))).orderBy(asc(staff.sortOrder), asc(staff.id)),
    db.select().from(staffServices),
  ]);
  return {
    categories: categories.map(({ id, name }) => ({
      id, name,
      services: serviceRows.filter((s) => s.categoryId === id).map((s) => ({
        id: s.id, name: s.name, description: s.description, priceCents: s.priceCents, priceIsFrom: s.priceType === "from",
        allergyNotice: s.allergyNotice,
        durationMin: phases.filter((p) => p.serviceId === s.id).reduce((sum, p) => sum + p.durationMin, 0),
        extras: extras.filter((e) => e.serviceId === s.id)
          .map((e) => ({ id: e.id, name: e.name, priceCents: e.priceCents, extraMin: e.extraMin })),
      })).filter((s) => s.durationMin > 0 && (panel || skills.some((k) => k.serviceId === s.id && staffRows.some((p) => p.id === k.staffId)))),
    })).filter((c) => c.services.length > 0),
    staff: staffRows.map((s) => ({ id: s.id, name: s.name, serviceIds: skills.filter((k) => k.staffId === s.id).map((k) => k.serviceId) })),
  };
}
export type Catalogue = Awaited<ReturnType<typeof loadCatalogue>>;

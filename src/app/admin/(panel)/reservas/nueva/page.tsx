import type { Metadata } from "next";
import { AppointmentForm } from "@/components/panel/appointment-form";
import { Card, PageTitle } from "@/components/panel/ui";
import { getDb } from "@/db/client";
import { requirePage } from "@/lib/auth/actor";
import { loadCatalogue } from "@/lib/booking/catalogue";
import { getCustomer } from "@/lib/panel/customers";
import { queryDate, queryText } from "@/lib/panel/query";

export const metadata: Metadata = { title: "Nueva cita" };

export default async function NewAppointmentPage({ searchParams }: PageProps<"/admin/reservas/nueva">) {
  const actor = await requirePage("agenda:all");
  const query = await searchParams;
  const db = await getDb();
  const customerId = queryText(query, "cliente");
  const [catalogue, found] = await Promise.all([loadCatalogue(db, { panel: true }), customerId ? getCustomer(db, actor, customerId) : null]);
  const time = queryText(query, "hora");
  const staffId = queryText(query, "profesional");
  return (
    <div className="max-w-3xl">
      <PageTitle>Nueva cita</PageTitle>
      <Card>
        <AppointmentForm
          catalogue={catalogue} staff={catalogue.staff}
          initial={{
            date: queryDate(query, "fecha"), time: /^\d\d:\d\d$/.test(time) ? time : "", notes: "", price: "",
            staffId: catalogue.staff.some((s) => s.id === staffId) ? staffId : "",
            customer: found && !found.customer.anonymizedAt ? { id: found.customer.id, name: found.customer.name, phone: found.customer.phone, email: found.customer.email } : null,
          }}
        />
      </Card>
    </div>
  );
}

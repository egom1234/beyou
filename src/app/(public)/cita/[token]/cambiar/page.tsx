import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Reschedule } from "@/components/booking/reschedule";
import { getDb } from "@/db/client";
import { BookingError } from "@/lib/booking/errors";
import { formatLongDate, formatTime } from "@/lib/booking/format";
import { findByToken, rescheduleWeek } from "@/lib/booking/manage";

export const metadata: Metadata = { title: "Cambiar la cita", robots: { index: false, follow: false }, referrer: "no-referrer" };

export default async function ReschedulePage({ params }: PageProps<"/cita/[token]/cambiar">) {
  const { token } = await params;
  const db = await getDb();
  const found = await findByToken(db, token);
  if (!found) notFound();
  const week = await rescheduleWeek(db, token, null).catch((error: unknown) => {
    if (error instanceof BookingError) return null;
    throw error;
  });
  if (!week) redirect(`/cita/${token}`);
  const start = found.appointment.startAt.getTime();
  return (
    <div className="mx-auto w-full max-w-2xl px-5 py-12">
      <h1 className="text-4xl">Cambiar día u hora</h1>
      <p className="mt-3">Ahora: {formatLongDate(start)}, {formatTime(start)}, con {found.staffName}. No la soltamos hasta que confirmes la nueva.</p>
      <Reschedule token={token} current={start} initialWeek={week} />
    </div>
  );
}

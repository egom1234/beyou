import Link from "next/link";
import { formatLongDate, formatPrice, formatTime } from "@/lib/booking/format";
import type { AgendaEntry } from "@/lib/panel/agenda";
import { StatusBadge } from "./ui";

export function AppointmentList({ entries, showDate = false }: { entries: AgendaEntry[]; showDate?: boolean }) {
  return (
    <ul className="divide-y">
      {entries.map((a) => (
        <li key={a.id}>
          <Link href={`/admin/reservas/${a.id}`} className="grid grid-cols-[3.5rem_1fr_auto] items-start gap-x-3 py-3 hover:bg-secondary">
            <span className="font-medium tabular-nums">{formatTime(a.startAt)}</span>
            <span className="min-w-0">
              {showDate && <span className="block text-sm text-muted-foreground first-letter:uppercase">{formatLongDate(a.startAt)}</span>}
              <span className="block font-medium">{a.customerName}</span>
              <span className="block text-sm text-muted-foreground">{a.services}. {a.staffName}, {formatPrice(a.priceCents, a.priceIsFrom)}</span>
            </span>
            <StatusBadge status={a.status} />
          </Link>
        </li>
      ))}
    </ul>
  );
}

"use client";

import type { Catalogue } from "@/lib/booking/catalogue";
import { formatDuration, formatPrice } from "@/lib/booking/format";

export type Selection = { serviceId: string; extraIds: string[] }[];

export function ServicePicker({ catalogue, value, onChange }: { catalogue: Catalogue; value: Selection; onChange: (value: Selection) => void }) {
  return (
    <div className="max-h-96 divide-y overflow-y-auto rounded border" tabIndex={0} role="group" aria-label="Servicios">
      {catalogue.categories.flatMap((c) => c.services).map((service) => {
        const picked = value.find((s) => s.serviceId === service.id);
        return (
          <div key={service.id} className="px-3 has-checked:bg-secondary">
            <label className="flex gap-3 py-2.5">
              <input type="checkbox" className="mt-0.5 size-5 shrink-0 accent-primary" checked={Boolean(picked)} disabled={!picked && value.length >= 5}
                onChange={() => onChange(picked ? value.filter((s) => s !== picked) : [...value, { serviceId: service.id, extraIds: [] }])} />
              <span className="flex-1">{service.name}</span>
              <span className="text-sm">{formatPrice(service.priceCents, service.priceIsFrom)}, {formatDuration(service.durationMin)}</span>
            </label>
            {picked && service.extras.map((extra) => (
              <label key={extra.id} className="flex gap-3 py-2 pl-8">
                <input type="checkbox" className="mt-0.5 size-5 shrink-0 accent-primary" checked={picked.extraIds.includes(extra.id)}
                  onChange={() => onChange(value.map((s) => s !== picked ? s : { ...s, extraIds: s.extraIds.includes(extra.id) ? s.extraIds.filter((e) => e !== extra.id) : [...s.extraIds, extra.id] }))} />
                <span className="flex-1">{extra.name}</span>
                <span className="text-sm">+{formatPrice(extra.priceCents)}</span>
              </label>
            ))}
          </div>
        );
      })}
    </div>
  );
}

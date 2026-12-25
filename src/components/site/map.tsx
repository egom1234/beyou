"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";

/** Google only learns about the visitor after they ask for the map. */
export function SalonMap({ place }: { place: string }) {
  const [open, setOpen] = useState(false);
  if (open) {
    return <iframe title={`Mapa: ${place}`} src={`https://www.google.com/maps?q=${encodeURIComponent(place)}&output=embed`} referrerPolicy="no-referrer-when-downgrade" className="h-96 w-full border" />;
  }
  return (
    <div className="flex h-96 flex-col items-start justify-end gap-4 bg-secondary p-6">
      <p className="max-w-sm">El mapa es de Google. Al abrirlo, Google recibe datos como tu dirección IP y puede usar cookies.</p>
      <Button type="button" size="touch" variant="outline" className="border-input" onClick={() => setOpen(true)}>Ver el mapa</Button>
    </div>
  );
}

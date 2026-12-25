"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { getRescheduleWeek, moveAppointment } from "@/app/(public)/cita/[token]/actions";
import { Button } from "@/components/ui/button";
import { formatTime } from "@/lib/booking/format";
import type { Week } from "@/lib/booking/week";
import { WeekPicker } from "./week-picker";

export function Reschedule({ token, current, initialWeek }: { token: string; current: number; initialWeek: Week }) {
  const router = useRouter();
  const [week, setWeek] = useState(initialWeek);
  const [start, setStart] = useState<number | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  async function load(from: string) {
    const next = await getRescheduleWeek(token, from).catch(() => null);
    if (next) setWeek(next);
    else setMessage("No se han podido cargar las horas. Recarga la página.");
  }
  function navigate(days: number) {
    const day = new Date(`${week.from}T12:00:00Z`);
    day.setUTCDate(day.getUTCDate() + days);
    startTransition(async () => {
      setMessage(null);
      setStart(null);
      await load(day.toISOString().slice(0, 10));
    });
  }
  function confirm() {
    startTransition(async () => {
      const error = await moveAppointment(token, start!).catch(() => "NETWORK" as const);
      if (error === null) return router.push(`/cita/${token}`);
      if (error === "SLOT_TAKEN" || error === "CLOSED") {
        setStart(null);
        await load(week.from);
        setMessage("Esa hora se acaba de ocupar. Tu cita sigue como estaba; elige otra hora.");
      } else setMessage("No se ha podido cambiar. Tu cita sigue como estaba; llámanos si necesitas ayuda.");
    });
  }

  return (
    <div className="mt-8">
      <WeekPicker week={week} loading={pending} selected={start} onSelect={setStart} onNavigate={navigate} />
      {message && <p role="alert" className="mt-6 border-l-4 border-destructive bg-card p-4">{message}</p>}
      <div className="sticky bottom-0 -mx-5 mt-10 flex items-center justify-between gap-4 border-t bg-background px-5 py-4">
        <Button asChild size="touch" variant="outline"><Link href={`/cita/${token}`}>Volver</Link></Button>
        <Button type="button" size="touch" disabled={start === null || start === current || pending} onClick={confirm}>
          {start === null ? "Elige una hora" : start === current ? "Es tu hora actual" : `Cambiar a las ${formatTime(start)}`}
        </Button>
      </div>
    </div>
  );
}

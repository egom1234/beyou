"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { formatDay, formatMonth, formatTime, formatWeekday, isMorning } from "@/lib/booking/format";
import { cn } from "@/lib/utils";
import type { Week } from "@/lib/booking/week";

type Props = {
  week: Week;
  loading: boolean;
  selected: number | null;
  onSelect: (start: number) => void;
  onNavigate: (days: number) => void;
};

export function WeekPicker({ week, loading, selected, onSelect, onNavigate }: Props) {
  const id = useId();
  const [picked, setPicked] = useState<string | null>(null);
  const day = week.days.find((d) => d.date === picked && d.starts.length > 0) ?? week.days.find((d) => d.starts.length > 0);
  const groups = [
    { name: "Mañana", starts: day?.starts.filter(isMorning) ?? [] },
    { name: "Tarde", starts: day?.starts.filter((s) => !isMorning(s)) ?? [] },
  ].filter((g) => g.starts.length > 0);

  return (
    <div aria-busy={loading} className={cn("transition-opacity", loading && "opacity-50")}>
      <div className="flex items-center justify-between">
        <p className="text-lg first-letter:uppercase">{formatMonth(week.from)}</p>
        <div className="flex gap-2">
          <Button type="button" variant="outline" className="size-11" aria-label="Semana anterior" disabled={!week.hasPrevious || loading} onClick={() => onNavigate(-7)}>
            <ChevronLeft aria-hidden />
          </Button>
          <Button type="button" variant="outline" className="size-11" aria-label="Semana siguiente" disabled={!week.hasNext || loading} onClick={() => onNavigate(7)}>
            <ChevronRight aria-hidden />
          </Button>
        </div>
      </div>

      <div role="group" aria-label="Día" className="mt-4 grid grid-cols-7 gap-1">
        {week.days.map(({ date, starts }) => (
          <button
            key={date} type="button" disabled={starts.length === 0 || loading} aria-pressed={date === day?.date}
            onClick={() => setPicked(date)}
            className="flex min-h-16 flex-col items-center justify-center rounded border border-transparent text-lg disabled:text-muted-foreground disabled:line-through aria-[pressed=false]:enabled:border-border aria-[pressed=false]:enabled:bg-card aria-[pressed=false]:enabled:hover:border-foreground aria-pressed:bg-primary aria-pressed:text-primary-foreground"
          >
            <span className="text-xs">{formatWeekday(date)}</span>{" "}
            {Number(date.slice(8))}
            {starts.length === 0 && <span className="sr-only">, sin huecos</span>}
          </button>
        ))}
      </div>

      <div aria-live="polite">
        {day ? (
          <p className="mt-8 font-medium first-letter:uppercase">{formatDay(day.date)}</p>
        ) : (
          <p className="mt-8">No hay huecos en estas fechas.</p>
        )}
      </div>
      {groups.map(({ name, starts }) => (
        <div key={name} role="group" aria-labelledby={`${id}-${name}`} className="mt-4">
          <p id={`${id}-${name}`} className="text-sm text-muted-foreground">{name}</p>
          <div className="mt-2 grid grid-cols-4 gap-2 sm:grid-cols-6">
            {starts.map((start) => (
              <button
                key={start} type="button" disabled={loading} aria-pressed={start === selected} onClick={() => onSelect(start)}
                className="h-11 rounded border bg-card tabular-nums hover:border-foreground aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground"
              >
                {formatTime(start)}
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

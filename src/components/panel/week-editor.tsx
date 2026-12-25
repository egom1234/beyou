"use client";

import { Plus, X } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { minutesToTime } from "@/lib/panel/query";
import { TextInput } from "./ui";

const DAYS = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"];
type Row = { key: number; weekday: number; start: string; end: string };
const toMinutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));

/** Edits several time ranges per weekday and submits them as JSON. */
export function WeekEditor({ name, value, emptyLabel }: { name: string; value: { weekday: number; startMin: number; endMin: number }[]; emptyLabel: string }) {
  const [rows, setRows] = useState<Row[]>(value.map((r, key) => ({ key, weekday: r.weekday, start: minutesToTime(r.startMin), end: minutesToTime(r.endMin % 1440) })));
  const [next, setNext] = useState(value.length);
  const update = (key: number, change: Partial<Row>) => setRows(rows.map((r) => (r.key === key ? { ...r, ...change } : r)));
  // An end of 00:00 means midnight at the end of the day.
  const json = JSON.stringify(rows.filter((r) => r.start && r.end).map((r) => ({ weekday: r.weekday, startMin: toMinutes(r.start), endMin: toMinutes(r.end) || 1440 })));
  return (
    <div className="@container divide-y rounded border">
      <input type="hidden" name={name} value={json} />
      {DAYS.map((day, index) => {
        const weekday = index + 1;
        const mine = rows.filter((r) => r.weekday === weekday);
        return (
          <div key={day} className="grid grid-cols-[minmax(0,1fr)] gap-2 p-3 @lg:grid-cols-[6rem_minmax(0,1fr)_auto] @lg:items-start">
            <p className="font-medium @lg:py-2.5">{day}</p>
            <div className="space-y-2">
              {mine.length === 0 && <p className="text-muted-foreground @lg:py-2.5">{emptyLabel}</p>}
              {mine.map((r) => (
                <div key={r.key} className="flex items-center gap-2">
                  <TextInput type="time" required aria-label={`${day}, desde`} value={r.start} onChange={(e) => update(r.key, { start: e.target.value })} className="min-w-0 max-w-32 px-2" />
                  <span>a</span>
                  <TextInput type="time" required aria-label={`${day}, hasta`} value={r.end} onChange={(e) => update(r.key, { end: e.target.value })} className="min-w-0 max-w-32 px-2" />
                  <Button type="button" variant="ghost" className="size-11 shrink-0" aria-label={`Quitar tramo del ${day.toLowerCase()}`} onClick={() => setRows(rows.filter((x) => x.key !== r.key))}><X aria-hidden /></Button>
                </div>
              ))}
            </div>
            <Button type="button" variant="outline" className="h-11 justify-self-start px-3" aria-label={`Añadir tramo al ${day.toLowerCase()}`} onClick={() => { setRows([...rows, { key: next, weekday, start: "", end: "" }]); setNext(next + 1); }}><Plus aria-hidden /> Añadir</Button>
          </div>
        );
      })}
    </div>
  );
}

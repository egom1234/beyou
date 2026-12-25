"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type PointerEvent, useEffect, useRef, useState, useTransition } from "react";
import { type AgendaResult, moveAppointment } from "@/app/admin/(panel)/agenda-actions";
import { Button } from "@/components/ui/button";
import { formatDay } from "@/lib/booking/format";
import { minutesToTime } from "@/lib/panel/query";
import { CONNECTION_ERROR } from "@/lib/panel/result";
import { type Status, STATUS_NAMES } from "@/lib/panel/status";
import { cn } from "@/lib/utils";
import { Check } from "./ui";

export type GridColumn = {
  key: string; title: string; href: string | null; date: string;
  /** Null when the column mixes stylists (week view of the whole team). */
  staffId: string | null;
  /** Working hours in minutes; the rest is shaded. */
  open: [number, number][];
};
export type GridEntry = {
  id: string; columnKey: string; startMin: number; endMin: number; busy: [number, number][];
  customer: string; services: string; staffName: string; color: string; status: Status;
};
type Props = { columns: GridColumn[]; entries: GridEntry[]; dayStart: number; dayEnd: number; canCreate: boolean };

const SCALE = 1.4; // pixels per minute
const STEP = 15;
const MOVABLE: Status[] = ["pending", "confirmed", "in_progress"];
type Drag = { id: string; columnKey: string; startMin: number };

/** Places overlapping entries side by side. */
function withLanes(entries: GridEntry[]) {
  const sorted = [...entries].sort((a, b) => a.startMin - b.startMin || b.endMin - a.endMin);
  const placed: { entry: GridEntry; lane: number; lanes: number }[] = [];
  let group: typeof placed = [];
  let groupEnd = -1;
  for (const entry of sorted) {
    if (entry.startMin >= groupEnd) group = [];
    const taken = new Set(group.filter((g) => g.entry.endMin > entry.startMin).map((g) => g.lane));
    let lane = 0;
    while (taken.has(lane)) lane++;
    const item = { entry, lane, lanes: 1 };
    group.push(item);
    placed.push(item);
    groupEnd = Math.max(group.length === 1 ? -1 : groupEnd, entry.endMin);
    const lanes = Math.max(...group.map((g) => g.lane)) + 1;
    for (const g of group) g.lanes = lanes;
  }
  return placed;
}

export function TimeGrid({ columns, entries, dayStart, dayEnd, canCreate }: Props) {
  const router = useRouter();
  const grid = useRef<HTMLDivElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const press = useRef<{ entry: GridEntry; x: number; y: number; grab: number; active: boolean; moved: boolean; timer?: number } | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [drop, setDrop] = useState<Drag | null>(null);
  const [problem, setProblem] = useState<AgendaResult | null>(null);
  const [notify, setNotify] = useState(true);
  const [pending, startTransition] = useTransition();

  // On touch screens a long press picks the appointment up; from then on the page must not scroll.
  useEffect(() => {
    const node = grid.current;
    const stop = (event: TouchEvent) => { if (press.current?.active) event.preventDefault(); };
    node?.addEventListener("touchmove", stop, { passive: false });
    return () => node?.removeEventListener("touchmove", stop);
  }, []);

  function minutesAt(clientY: number): number {
    const top = grid.current!.querySelector("[data-column]")!.getBoundingClientRect().top;
    return dayStart + (clientY - top) / SCALE;
  }
  function columnAt(clientX: number): string | undefined {
    const nodes = [...grid.current!.querySelectorAll<HTMLElement>("[data-column]")];
    return nodes.find((n) => { const box = n.getBoundingClientRect(); return clientX >= box.left && clientX < box.right; })?.dataset.column;
  }

  function onPointerDown(event: PointerEvent, entry: GridEntry) {
    if (event.button !== 0 || !MOVABLE.includes(entry.status)) return;
    const target = event.currentTarget;
    const state = { entry, x: event.clientX, y: event.clientY, grab: minutesAt(event.clientY) - entry.startMin, active: event.pointerType === "mouse", moved: false, timer: 0 };
    if (!state.active) {
      const { pointerId } = event;
      state.timer = window.setTimeout(() => {
        state.active = true;
        target.setPointerCapture(pointerId);
        setDrag({ id: entry.id, columnKey: entry.columnKey, startMin: entry.startMin });
      }, 400);
    }
    press.current = state;
  }
  function onPointerMove(event: PointerEvent) {
    const state = press.current;
    if (!state) return;
    const distance = Math.hypot(event.clientX - state.x, event.clientY - state.y);
    if (!state.active) {
      if (distance > 8) endPress(); // it is a scroll
      return;
    }
    if (!state.moved && distance < 5) return;
    if (!state.moved) event.currentTarget.setPointerCapture(event.pointerId);
    state.moved = true;
    const length = state.entry.endMin - state.entry.startMin;
    const raw = Math.round((minutesAt(event.clientY) - state.grab) / STEP) * STEP;
    setDrag((current) => ({
      id: state.entry.id, columnKey: columnAt(event.clientX) ?? current?.columnKey ?? state.entry.columnKey,
      startMin: Math.min(Math.max(raw, dayStart), Math.max(dayStart, dayEnd - length)),
    }));
  }
  function endPress() {
    window.clearTimeout(press.current?.timer);
    press.current = null;
    setDrag(null);
  }
  function onPointerUp() {
    const state = press.current;
    if (state?.moved && drag && (drag.columnKey !== state.entry.columnKey || drag.startMin !== state.entry.startMin)) {
      setDrop(drag);
      setNotify(true);
      setProblem(null);
      dialog.current?.showModal();
    }
    // The click that follows a drag must not open the appointment.
    const moved = state?.moved ?? false;
    endPress();
    if (moved) {
      const block = (e: MouseEvent) => { e.preventDefault(); e.stopPropagation(); };
      window.addEventListener("click", block, { capture: true, once: true });
      window.setTimeout(() => window.removeEventListener("click", block, { capture: true }), 0);
    }
  }

  function confirmMove() {
    const column = columns.find((c) => c.key === drop?.columnKey);
    if (!drop || !column) return;
    startTransition(async () => {
      const override = problem !== null && !problem.ok && "outside" in problem;
      const result = await moveAppointment(drop.id, { date: column.date, minutes: drop.startMin, staffId: column.staffId, override, notify })
        .catch((): AgendaResult => ({ ok: false, error: CONNECTION_ERROR }));
      if (result.ok) dialog.current?.close();
      setProblem(result.ok ? null : result);
    });
  }

  const hours = Array.from({ length: Math.ceil((dayEnd - dayStart) / 60) }, (_, i) => dayStart + i * 60);
  const height = (dayEnd - dayStart) * SCALE;
  const shown = drag ?? drop;
  const placed = entries.map((e) => (e.id === shown?.id ? { ...e, columnKey: shown.columnKey, startMin: shown.startMin, endMin: shown.startMin + e.endMin - e.startMin, busy: e.busy.map(([a, b]): [number, number] => [a + shown.startMin - e.startMin, b + shown.startMin - e.startMin]) } : e));
  const dropEntry = entries.find((e) => e.id === drop?.id);
  const dropColumn = columns.find((c) => c.key === drop?.columnKey);

  return (
    <>
      <div className="overflow-x-auto rounded border bg-card" tabIndex={0} role="region" aria-label="Agenda">
        <div ref={grid} className="relative grid select-none" style={{ gridTemplateColumns: `3.25rem repeat(${columns.length}, minmax(${columns.length > 1 ? "8.5rem" : "0"}, 1fr))` }}>
          <div className="sticky left-0 z-20 border-b bg-card" />
          {columns.map((c) => (
            <div key={c.key} className="border-b border-l px-2 py-2 text-center text-sm font-medium first-letter:uppercase">
              {c.href ? <Link href={c.href} className="underline-offset-4 hover:underline">{c.title}</Link> : c.title}
            </div>
          ))}
          <div className="sticky left-0 z-20 bg-card" style={{ height }}>
            {hours.map((h) => <span key={h} className="absolute right-2 text-xs text-muted-foreground tabular-nums" style={{ top: (h - dayStart) * SCALE + 2 }}>{minutesToTime(h)}</span>)}
          </div>
          {columns.map((column) => (
            <div
              key={column.key} data-column={column.key} className="relative border-l bg-secondary" style={{ height }}
              onClick={(event) => {
                if (!canCreate || event.target instanceof Element && event.target.closest("a")) return;
                const minutes = Math.floor(minutesAt(event.clientY) / STEP) * STEP;
                router.push(`/admin/reservas/nueva?fecha=${column.date}&hora=${minutesToTime(minutes)}${column.staffId ? `&profesional=${column.staffId}` : ""}`);
              }}
            >
              {column.open.map(([from, to]) => <div key={from} className="absolute inset-x-0 bg-card" style={{ top: (from - dayStart) * SCALE, height: (to - from) * SCALE }} />)}
              {hours.map((h) => <div key={h} className="pointer-events-none absolute inset-x-0 border-t" style={{ top: (h - dayStart) * SCALE }} />)}
              {withLanes(placed.filter((e) => e.columnKey === column.key)).map(({ entry, lane, lanes }) => {
                const done = !MOVABLE.includes(entry.status);
                return (
                  <Link
                    key={entry.id} href={`/admin/reservas/${entry.id}`} draggable={false} data-entry={entry.id}
                    onPointerDown={(e) => onPointerDown(e, entry)} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={endPress}
                    onContextMenu={(e) => { if (press.current) e.preventDefault(); }}
                    className={cn("absolute z-10 overflow-hidden rounded border border-l-4 bg-card text-xs leading-tight hover:z-20 focus-visible:z-20", done ? "border-dashed" : "cursor-grab", drag?.id === entry.id && "z-30 cursor-grabbing shadow-lg")}
                    style={{
                      top: (entry.startMin - dayStart) * SCALE + 1, height: Math.max((entry.endMin - entry.startMin) * SCALE - 2, 20),
                      left: `calc(${(lane / lanes) * 100}% + 2px)`, width: `calc(${100 / lanes}% - 4px)`, borderLeftColor: entry.color,
                    }}
                  >
                    {/* Tinted while the stylist is working; plain while a colour sets. */}
                    {entry.busy.map(([from, to]) => <span key={from} aria-hidden className="absolute inset-x-0 bg-secondary" style={{ top: (from - entry.startMin) * SCALE, height: (to - from) * SCALE }} />)}
                    <span className="relative block px-1.5 py-1">
                      <span className="block font-medium tabular-nums">{minutesToTime(entry.startMin)} {entry.customer}</span>
                      <span className="block">{entry.services}</span>
                      {column.staffId === null && <span className="block">{entry.staffName}</span>}
                      {entry.status !== "confirmed" && <span className="block font-medium">{STATUS_NAMES[entry.status]}</span>}
                    </span>
                  </Link>
                );
              })}
            </div>
          ))}
        </div>
      </div>

      <dialog ref={dialog} aria-label="Mover cita" onClose={() => { setDrop(null); setProblem(null); }} className="m-auto w-[min(28rem,calc(100vw-2rem))] rounded border bg-card p-6 text-foreground backdrop:bg-black/50">
        {dropEntry && dropColumn && drop && (
          <p className="text-lg">
            Mover a {dropEntry.customer} al {formatDay(dropColumn.date)} a las {minutesToTime(drop.startMin)}{dropColumn.staffId && dropColumn.staffId !== columns.find((c) => c.key === dropEntry.columnKey)?.staffId ? `, con ${dropColumn.title}` : ""}.
          </p>
        )}
        <Check label="Avisar al cliente por email" checked={notify} onChange={(e) => setNotify(e.target.checked)} />
        {problem && !problem.ok && <p role="alert" className="mt-4 border-l-4 border-destructive bg-background px-4 py-3">{problem.error}</p>}
        <div className="mt-6 flex flex-wrap justify-end gap-3">
          <Button type="button" variant="outline" className="h-11 px-4 text-base" onClick={() => dialog.current?.close()}>Dejar como estaba</Button>
          {(!problem || problem.ok || "outside" in problem) && (
            <Button type="button" className="h-11 px-4 text-base" disabled={pending} onClick={confirmMove}>{problem ? "Mover igualmente" : "Mover cita"}</Button>
          )}
        </div>
      </dialog>
    </>
  );
}

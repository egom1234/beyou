import type { FrozenExtra, FrozenPhase } from "@/db/schema";
import { type Range, union } from "./ranges";
import { MINUTE } from "./time";

export type PlanItem = {
  serviceId: string;
  name: string;
  priceCents: number;
  priceType: "fixed" | "from";
  cleanupMin: number;
  releaseDuringWait: boolean;
  phases: FrozenPhase[];
  extras: FrozenExtra[];
};

export type BookingPlan = {
  items: PlanItem[];
  priceCents: number;
  priceIsFrom: boolean;
  /** Time the customer spends in the salon, without cleanup. */
  durationMin: number;
  /** When the stylist is busy, in minutes from the start, cleanup included. */
  busy: Range[];
};

/**
 * Services run one after another. Extra minutes extend the first active phase.
 * Cleanup happens once, after the customer leaves, using the longest margin.
 */
export function buildPlan(items: PlanItem[]): BookingPlan {
  if (items.length === 0) throw new RangeError("A booking needs at least one service");
  let clock = 0;
  let priceCents = 0;
  const busy: Range[] = [];

  for (const item of items) {
    let extraMin = item.extras.reduce((sum, extra) => sum + extra.extraMin, 0);
    priceCents += item.priceCents + item.extras.reduce((sum, extra) => sum + extra.priceCents, 0);
    for (const phase of item.phases) {
      let minutes = phase.durationMin;
      if (phase.kind === "active") {
        minutes += extraMin;
        extraMin = 0;
      }
      if (phase.kind === "active" || !item.releaseDuringWait) busy.push({ start: clock, end: clock + minutes });
      clock += minutes;
    }
  }

  const cleanup = Math.max(...items.map((item) => item.cleanupMin));
  if (cleanup > 0) busy.push({ start: clock, end: clock + cleanup });
  return {
    items, priceCents, priceIsFrom: items.some((item) => item.priceType === "from"), durationMin: clock, busy: union(busy),
  };
}

export function busyAt(plan: BookingPlan, start: number): Range[] {
  return plan.busy.map((b) => ({ start: start + b.start * MINUTE, end: start + b.end * MINUTE }));
}

export function spanAt(plan: BookingPlan, start: number): Range {
  return { start, end: start + plan.durationMin * MINUTE };
}

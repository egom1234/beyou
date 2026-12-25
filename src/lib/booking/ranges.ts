/** Half-open range [start, end). */
export type Range = { start: number; end: number };

export function overlaps(a: Range, b: Range): boolean {
  return a.start < b.end && b.start < a.end;
}

/** Sorts and joins ranges that touch or overlap. */
export function union(ranges: Range[]): Range[] {
  const result: Range[] = [];
  for (const range of [...ranges].sort((a, b) => a.start - b.start)) {
    const last = result.at(-1);
    if (last && range.start <= last.end) last.end = Math.max(last.end, range.end);
    else result.push({ ...range });
  }
  return result;
}

export function subtract(ranges: Range[], removed: Range[]): Range[] {
  let result = ranges;
  for (const cut of removed) {
    result = result.flatMap((range) => {
      if (!overlaps(range, cut)) return [range];
      return [{ start: range.start, end: cut.start }, { start: cut.end, end: range.end }].filter((r) => r.start < r.end);
    });
  }
  return result;
}

export function fitsInside(range: Range, containers: Range[]): boolean {
  return containers.some((c) => c.start <= range.start && range.end <= c.end);
}

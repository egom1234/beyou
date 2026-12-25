export type CalendarEvent = {
  id: string; start: number; end: number; title: string; location: string; description: string;
  /** Must grow with every change so calendars replace the old version. */
  sequence: number; stamp: number; cancelled?: boolean;
};

const utc = (instant: number) => new Date(instant).toISOString().replace(/[-:]|\.\d{3}/g, "");
const text = (value: string) => value.replace(/\\/g, "\\\\").replace(/\r?\n/g, "\\n").replace(/[,;]/g, "\\$&");

/** Lines may not exceed 75 bytes; continuation lines start with a space. */
function fold(line: string): string {
  const parts: string[] = [];
  let current = "", bytes = 0;
  for (const char of line) {
    const size = Buffer.byteLength(char);
    if (bytes + size > 74) {
      parts.push(current);
      current = "";
      bytes = 0;
    }
    current += char;
    bytes += size;
  }
  return [...parts, current].join("\r\n ");
}

export function toIcs(event: CalendarEvent): string {
  return [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Be you.//Reservas//ES", `METHOD:${event.cancelled ? "CANCEL" : "PUBLISH"}`,
    "BEGIN:VEVENT", `UID:${event.id}@beyou`, `DTSTAMP:${utc(event.stamp)}`, `SEQUENCE:${event.sequence}`,
    `DTSTART:${utc(event.start)}`, `DTEND:${utc(event.end)}`, `STATUS:${event.cancelled ? "CANCELLED" : "CONFIRMED"}`,
    `SUMMARY:${text(event.title)}`, `LOCATION:${text(event.location)}`, `DESCRIPTION:${text(event.description)}`,
    "END:VEVENT", "END:VCALENDAR", "",
  ].map(fold).join("\r\n");
}

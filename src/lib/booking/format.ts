// Safe for the browser: Intl only, always in the salon's time zone.
const timeZone = "Europe/Madrid";
const time = new Intl.DateTimeFormat("es-ES", { timeZone, hour: "2-digit", minute: "2-digit" });
const longDate = new Intl.DateTimeFormat("es-ES", { timeZone, weekday: "long", day: "numeric", month: "long" });
const fullDate = new Intl.DateTimeFormat("es-ES", { timeZone, weekday: "long", day: "numeric", month: "long", year: "numeric" });
const weekday = new Intl.DateTimeFormat("es-ES", { timeZone, weekday: "short" });
const month = new Intl.DateTimeFormat("es-ES", { timeZone, month: "long", year: "numeric" });
const hour = new Intl.DateTimeFormat("en-GB", { timeZone, hour: "numeric", hourCycle: "h23" });

/** Midday UTC falls on the same calendar day in Madrid. */
const dayInstant = (date: string) => new Date(`${date}T12:00:00Z`);

export const formatTime = (instant: number) => time.format(instant);
export const formatLongDate = (instant: number) => longDate.format(instant);
export const formatDay = (date: string) => longDate.format(dayInstant(date));
/** With the year, for dates that may be far away. */
export const formatFullDay = (date: string) => fullDate.format(dayInstant(date));
export const formatWeekday = (date: string) => weekday.format(dayInstant(date)).replace(".", "");
export const formatMonth = (date: string) => month.format(dayInstant(date));
export const isMorning = (instant: number) => Number(hour.format(instant)) < 14;

export function formatPrice(cents: number, from = false): string {
  const euros = new Intl.NumberFormat("es-ES", {
    style: "currency", currency: "EUR", minimumFractionDigits: cents % 100 === 0 ? 0 : 2,
  }).format(cents / 100);
  return from ? `desde ${euros}` : euros;
}

export function formatDuration(minutes: number): string {
  const hours = Math.floor(minutes / 60), rest = minutes % 60;
  return [hours > 0 && `${hours} h`, rest > 0 && `${rest} min`].filter(Boolean).join(" ");
}

/** "651 735 956" for Spanish numbers; others stay as they are. */
export const formatPhone = (phone: string) => phone.replace(/^\+34(\d{3})(\d{3})(\d{3})$/, "$1 $2 $3");

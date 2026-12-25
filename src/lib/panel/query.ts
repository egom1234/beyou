import { dateSchema } from "@/lib/booking/contact";
import { localDate } from "@/lib/booking/time";

type Query = Record<string, string | string[] | undefined>;

export const queryText = (query: Query, key: string): string => {
  const value = query[key];
  return typeof value === "string" ? value.slice(0, 100) : "";
};
export const queryDate = (query: Query, key: string, fallback = localDate(Date.now())): string => {
  const parsed = dateSchema.safeParse(query[key]);
  return parsed.success ? parsed.data : fallback;
};
export const queryPage = (query: Query): number => Math.max(1, Math.trunc(Number(queryText(query, "pagina"))) || 1);

export const minutesToTime = (minutes: number): string =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

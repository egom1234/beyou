import "server-only";
import { eq } from "drizzle-orm";
import type { Db } from "@/db/client";
import { settings } from "@/db/schema";
import { type Settings, type SettingsKey, settingsSchemas } from "./schema";

/** Stored values over defaults; missing keys fall back to the default. */
export async function getSettings<K extends SettingsKey>(db: Db, key: K): Promise<Settings<K>> {
  const row = await db.query.settings.findFirst({ where: eq(settings.key, key) });
  return settingsSchemas[key].parse(row?.value ?? {}) as Settings<K>;
}

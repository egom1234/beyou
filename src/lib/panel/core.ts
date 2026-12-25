import "server-only";
import type { BatchItem } from "drizzle-orm/batch";
import { type AnyColumn, type SQL, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { auditLog } from "@/db/schema";
import type { Actor } from "@/lib/auth/permissions";

/** An error whose message is written for the person using the panel. */
export class PanelError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PanelError";
  }
}

export type Statement = BatchItem<"sqlite">;
export async function writeAll(db: Db, statements: Statement[]): Promise<void> {
  if (statements.length > 0) await db.batch(statements as [Statement, ...Statement[]]);
}

/** For customers, record which fields changed but never their values: erasing a customer must erase everything. */
export function audit(db: Db, actor: Actor, entity: string, entityId: string, action: string, changes: Record<string, unknown> = {}) {
  return db.insert(auditLog).values({ actor: "user", userId: actor.id, entity, entityId, action, changes });
}

const ACCENTS = [["á", "a"], ["é", "e"], ["í", "i"], ["ó", "o"], ["ú", "u"], ["ü", "u"], ["à", "a"], ["è", "e"], ["ò", "o"], ["ç", "c"], ["ñ", "n"]] as const;
export function foldText(text: string): string {
  return text.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
}
/** Accent-insensitive "contains". Avoids LIKE, which D1 limits to 50 bytes. */
export function containsText(column: AnyColumn, search: string): SQL {
  let folded = sql`lower(${column})`;
  for (const [accented, plain] of ACCENTS) {
    folded = sql`replace(replace(${folded}, ${sql.raw(`'${accented}'`)}, ${sql.raw(`'${plain}'`)}), ${sql.raw(`'${accented.toUpperCase()}'`)}, ${sql.raw(`'${plain}'`)})`;
  }
  return sql`instr(${folded}, ${foldText(search)}) > 0`;
}

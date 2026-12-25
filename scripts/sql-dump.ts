/** Splits a dump into statements, respecting quotes and trigger bodies. */
export function splitStatements(sql: string): string[] {
  const statements: string[] = [];
  let start = 0, quote = "";
  for (let i = 0; i < sql.length; i++) {
    const char = sql[i]!;
    if (quote) {
      if (char === quote) quote = ""; // a doubled quote closes and opens again
    } else if (char === "'" || char === '"' || char === "`") quote = char;
    else if (char === ";") {
      const statement = sql.slice(start, i + 1).trim();
      if (/^CREATE TRIGGER/i.test(statement) && !/\bEND;$/i.test(statement)) continue;
      statements.push(statement);
      start = i + 1;
    }
  }
  const rest = sql.slice(start).trim();
  if (rest) throw new Error("La copia está incompleta: termina a mitad de una instrucción.");
  return statements;
}

/**
 * D1 exports each table followed by its rows, so rows can point to tables that do
 * not exist yet and the file cannot be restored. This creates every table first.
 */
export function makeRestorable(sql: string): string {
  const statements = splitStatements(sql);
  const rank = (s: string) => (/^PRAGMA/i.test(s) ? 0 : /^CREATE TABLE/i.test(s) ? 1 : 2);
  return statements.map((s, i) => ({ s, i })).sort((a, b) => rank(a.s) - rank(b.s) || a.i - b.i).map(({ s }) => s).join("\n") + "\n";
}

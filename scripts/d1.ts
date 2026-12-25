import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

/** Runs SQL on the local database, or on production with --remote. BEYOU_PERSIST_TO picks another local copy (tests). */
export function runSql(sql: string, remote: boolean): void {
  const persistTo = process.env.BEYOU_PERSIST_TO;
  const target = remote ? ["--remote"] : ["--local", ...(persistTo ? ["--persist-to", persistTo] : [])];
  const dir = mkdtempSync(path.join(tmpdir(), "beyou-")); // readable only by this user
  try {
    const file = path.join(dir, "run.sql");
    writeFileSync(file, sql, { mode: 0o600 });
    const result = spawnSync(
      "npx", ["wrangler", "d1", "execute", "beyou", ...target, "--yes", "--file", file],
      { encoding: "utf8", env: { ...process.env, WRANGLER_HIDE_BANNER: "true" } },
    );
    if (result.status !== 0) throw new Error(result.stderr || result.stdout);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

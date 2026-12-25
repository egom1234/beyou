import { spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { makeRestorable } from "./sql-dump";

// Copies the production database (or the local one with --local) to backups/.
const target = process.argv.includes("--local") ? "--local" : "--remote";
mkdirSync("backups", { recursive: true, mode: 0o700 });
const file = `backups/beyou-${new Date().toISOString().slice(0, 16).replace(/[T:]/g, "-")}.sql`;
const result = spawnSync("npx", ["wrangler", "d1", "export", "DB", target, `--output=${file}`], { stdio: "inherit" });
if (result.status !== 0) process.exit(1);
writeFileSync(file, makeRestorable(readFileSync(file, "utf8")));
chmodSync(file, 0o600); // it holds customer data
console.log(`Copia guardada en ${file}. Contiene datos de clientes: guárdala en un lugar seguro.`);

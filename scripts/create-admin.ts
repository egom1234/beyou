import { randomUUID } from "node:crypto";
import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import { z } from "zod";
import { quote } from "../src/db/seed-data";
import { hashPassword, MIN_PASSWORD_LENGTH } from "../src/lib/auth/password";
import { runSql } from "./d1";

let muted = false;
const output = new Writable({
  write(chunk, _encoding, done) {
    if (!muted) process.stdout.write(chunk);
    done();
  },
});

async function askAll() {
  const { ADMIN_NAME, ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;
  if (ADMIN_NAME && ADMIN_EMAIL && ADMIN_PASSWORD) {
    return { name: ADMIN_NAME, email: ADMIN_EMAIL, password: ADMIN_PASSWORD };
  }
  const rl = createInterface({ input: process.stdin, output, terminal: true });
  const name = await rl.question("Nombre: ");
  const email = await rl.question("Email: ");
  process.stdout.write(`Contraseña (mínimo ${MIN_PASSWORD_LENGTH} caracteres, no se muestra): `);
  muted = true;
  const password = await rl.question("");
  muted = false;
  rl.close();
  process.stdout.write("\n");
  return { name, email, password };
}

async function main() {
  const { name, email, password } = z.object({
    name: z.string().trim().min(1, "Falta el nombre."),
    email: z.string().trim().toLowerCase().pipe(z.email("Email no válido.")),
    password: z.string().min(MIN_PASSWORD_LENGTH, `La contraseña necesita ${MIN_PASSWORD_LENGTH} caracteres.`).max(200),
  }).parse(await askAll());
  const values = [randomUUID(), email, name, await hashPassword(password), "admin"].map(quote).join(", ");
  runSql(`INSERT INTO users (id, email, name, password_hash, role) VALUES (${values});`, process.argv.includes("--remote"));
  console.log(`Administrador creado: ${email}`);
}

main().catch((error: unknown) => {
  if (error instanceof z.ZodError) console.error(error.issues.map((i) => i.message).join("\n"));
  else if (String(error).includes("UNIQUE")) console.error("Ya existe un usuario con ese email.");
  else console.error(error);
  process.exit(1);
});

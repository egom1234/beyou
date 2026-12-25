import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { test } from "@playwright/test";
import { heading } from "./helpers";

test("sign in once for the page checks", async ({ page }) => {
  const password = randomUUID();
  const email = `pages-${password.slice(0, 8)}@example.com`;
  execFileSync("npm", ["run", "admin:create"], { env: { ...process.env, ADMIN_NAME: "Prueba páginas", ADMIN_EMAIL: email, ADMIN_PASSWORD: password } });
  await page.goto("/admin/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Contraseña").fill(password);
  await page.getByRole("button", { name: "Entrar" }).click();
  await heading(page, /^Hola/);
  await page.context().storageState({ path: ".wrangler/e2e-session.json" });
});

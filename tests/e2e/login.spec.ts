import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { runSql } from "../../scripts/d1";

const email = `e2e-${randomUUID()}@example.com`;
const password = randomUUID();

test.beforeAll(() => {
  execFileSync("npm", ["run", "admin:create"], {
    env: { ...process.env, ADMIN_NAME: "Prueba E2E", ADMIN_EMAIL: email, ADMIN_PASSWORD: password },
  });
});
test.afterAll(() => {
  runSql(`DELETE FROM users WHERE email = '${email}'; DELETE FROM login_attempts WHERE instr(key, '${email}') > 0;`, false);
});

test("the panel needs a valid login, and logout ends it", async ({ page }) => {
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/admin\/login$/);

  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Contraseña").fill("incorrecta");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.locator("#login-error")).toContainText("incorrectos");

  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Contraseña").fill(password);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Hola, Prueba E2E" })).toBeVisible();

  await page.getByRole("button", { name: "Cerrar sesión" }).click();
  await expect(page).toHaveURL(/\/admin\/login$/);
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/admin\/login$/);
});

test("the home page shows the salon contact links", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Be you.", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Llamar" })).toHaveAttribute("href", "tel:+34651735956");
});

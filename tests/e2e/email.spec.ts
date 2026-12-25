import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { runSql } from "../../scripts/d1";
import { audit, fillContact, heading, hours, toCalendar } from "./helpers";

test("booking emails, the reminder task and the text editor", async ({ page, browser, request }) => {
  await toCalendar(page, [/Corte hombre/], /Profesional 1/);
  await hours(page).first().click();
  await page.getByRole("button", { name: /^Continuar/ }).click();
  await fillContact(page, "Mar Correo", "614000001");
  await page.getByRole("button", { name: "Confirmar reserva" }).click();
  await heading(page, "Tu cita está confirmada");
  const link = new URL(page.url()).pathname;
  const ics = await page.request.get(`${link}/calendario.ics`);
  expect(ics.headers()["content-type"]).toContain("text/calendar");
  expect(await ics.text()).toContain("BEGIN:VEVENT");

  // The scheduled task is closed to the public, and runs through the Worker's own handler.
  expect((await request.post("/api/cron")).status()).toBe(401);
  // Pretend the visit is tomorrow and was booked days ago.
  runSql("UPDATE appointments SET created_at = created_at - 604800000, start_at = unixepoch() * 1000 + 72000000, end_at = unixepoch() * 1000 + 73800000, scheduled_by = 'panel' WHERE customer_id = (SELECT id FROM customers WHERE name = 'Mar Correo');", false);
  expect((await request.get("/__scheduled?cron=*/15+*+*+*+*")).ok()).toBe(true);

  const password = randomUUID();
  const email = `emails-${password.slice(0, 8)}@example.com`;
  execFileSync("npm", ["run", "admin:create"], { env: { ...process.env, ADMIN_NAME: "Prueba emails", ADMIN_EMAIL: email, ADMIN_PASSWORD: password } });
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const panel = await context.newPage();
  await panel.goto("/admin/login");
  await panel.getByLabel("Email").fill(email);
  await panel.getByLabel("Contraseña").fill(password);
  await panel.getByRole("button", { name: "Entrar" }).click();
  await heading(panel, /^Hola/);

  await panel.goto("/admin/ajustes/emails");
  const entry = (name: string) => panel.locator("li", { hasText: name }).first();
  await expect(entry("Recordatorio")).toContainText("Guardado, sin enviar");
  await entry("Recordatorio").getByRole("link", { name: "Leer email" }).click();
  await heading(panel, /^Recordatorio: .* tu cita en Be you\.$/);
  const body = panel.frameLocator("iframe");
  await expect(body.getByText("Hola, Mar Correo:")).toBeVisible();
  await expect(body.getByRole("link", { name: "Ver mi cita" })).toHaveAttribute("href", `http://localhost:8799${link}`);
  await audit(panel, "p-email-guardado");

  await panel.goto("/admin/ajustes/emails");
  await panel.locator("summary", { hasText: "Cita cancelada" }).click();
  const editor = panel.locator("details[open]");
  await editor.getByLabel("Asunto").fill("Cancelada: {fechas}");
  await editor.getByRole("button", { name: "Guardar texto" }).click();
  await expect(editor.getByRole("alert")).toContainText("{fechas}");
  await editor.getByLabel("Asunto").fill("Cancelada: {fecha}");
  await editor.getByRole("button", { name: "Guardar texto" }).click();
  await expect(panel.getByText("Cita cancelada (editado)")).toBeVisible();
  await panel.locator("details[open]").getByRole("button", { name: "Crear una prueba" }).click();
  await expect(entry("Prueba: Cita cancelada")).toContainText("Guardado, sin enviar");
  await audit(panel, "p-emails");
  await context.close();
});

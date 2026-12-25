import { expect, type Page, test } from "@playwright/test";
import { fillContact, heading, hours, toCalendar } from "../e2e/helpers";

const answered = (page: Page) => expect(page.locator('[name="cf-turnstile-response"]')).toHaveValue(/.+/, { timeout: 15_000 });

test.describe("accepting", () => {
  test.use({ baseURL: "http://localhost:8801" });
  test("books, also after going back and returning to the form", async ({ page }) => {
    await toCalendar(page, [/Corte hombre/]);
    await hours(page).first().click();
    await page.getByRole("button", { name: /^Continuar/ }).click();
    await answered(page);
    await page.goBack();
    await heading(page, "¿Cuándo?");
    await hours(page).first().click();
    await page.getByRole("button", { name: /^Continuar/ }).click();
    await answered(page);
    await fillContact(page, "Ana Prueba", "612000001");
    await page.getByRole("button", { name: "Confirmar reserva" }).click();
    await heading(page, "Tu cita está confirmada");
  });
});

test.describe("rejecting", () => {
  test.use({ baseURL: "http://localhost:8802" });
  test("explains the problem and offers a new check", async ({ page }) => {
    await toCalendar(page, [/Corte hombre/]);
    await hours(page).first().click();
    await page.getByRole("button", { name: /^Continuar/ }).click();
    await answered(page);
    await fillContact(page, "Ana Prueba", "612000001");
    await page.getByRole("button", { name: "Confirmar reserva" }).click();
    await expect(page.getByRole("main").getByRole("alert")).toBeVisible();
    await answered(page);
    await expect(page.getByLabel("Nombre")).toHaveValue("Ana Prueba");
  });
});

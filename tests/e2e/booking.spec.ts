import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { runSql } from "../../scripts/d1";

const SHOTS = process.env.SCREENSHOT_DIR;

/** Checks accessibility and horizontal overflow; optionally saves a screenshot. */
async function audit(page: Page, name: string) {
  // Half-finished colour transitions would be measured as low contrast.
  await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => null))));
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" | ")}`), name).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${name}: overflow`).toBeLessThanOrEqual(0);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
}
const heading = (page: Page, name: string) => expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
const hours = (page: Page) => page.getByRole("button", { name: /^\d\d:\d\d$/ });

async function toCalendar(page: Page, services: RegExp[], staff = /Sin preferencia/) {
  await page.goto("/reservar");
  for (const name of services) await page.getByRole("checkbox", { name }).check();
  await page.getByRole("button", { name: "Continuar" }).click();
  await page.getByRole("radio", { name: staff }).check();
  await page.getByRole("button", { name: "Ver horas" }).click();
  await heading(page, "¿Cuándo?");
}
async function fillContact(page: Page, name: string, phone: string) {
  await page.getByLabel("Nombre").fill(name);
  await page.getByLabel("Teléfono").fill(phone);
  await page.getByLabel("Email").fill(`${phone}@example.com`);
  await page.getByRole("checkbox", { name: /política de privacidad/ }).check();
}

test("books tint and haircut, then moves and cancels it", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("link", { name: "Llamar" })).toHaveAttribute("href", "tel:+34651735956");
  await audit(page, "1-inicio");

  await page.goto("/reservar");
  await page.getByRole("checkbox", { name: /Tinte raíz/ }).check();
  await page.getByRole("checkbox", { name: /Corte mujer/ }).check();
  await page.getByRole("checkbox", { name: /Pelo largo/ }).check();
  await expect(page.getByRole("note")).toContainText("prueba de alergia");
  await audit(page, "2-servicios");
  await page.getByRole("button", { name: "Continuar" }).click();
  await heading(page, "¿Con quién?");
  await audit(page, "3-profesional");
  await page.getByRole("button", { name: "Ver horas" }).click();
  await heading(page, "¿Cuándo?");
  await hours(page).first().click();
  await audit(page, "4-hora");
  await page.getByRole("button", { name: /^Continuar/ }).click();
  await heading(page, "Tus datos");
  await expect(page.getByText("2 h 35 min")).toBeVisible();

  await page.getByRole("button", { name: "Confirmar reserva" }).click();
  await expect(page.getByText("Escribe tu nombre.")).toBeVisible();
  await expect(page.getByRole("checkbox", { name: /novedades/ })).not.toBeChecked();
  await audit(page, "5-datos-errores");
  await fillContact(page, "Ana Prueba", "612000001");
  await page.getByRole("button", { name: "Confirmar reserva" }).click();

  await heading(page, "Tu cita está confirmada");
  await expect(page.getByText("65 €, 2 h 35 min")).toBeVisible();
  await audit(page, "6-cita");

  await page.getByRole("link", { name: "Cambiar día u hora" }).click();
  await heading(page, "Cambiar día u hora");
  const target = hours(page).last();
  const time = (await target.textContent())!;
  await target.click();
  await audit(page, "7-cambiar");
  await page.getByRole("button", { name: `Cambiar a las ${time}` }).click();
  await heading(page, "Tu cita está confirmada");
  await expect(page.locator("dd").first()).toContainText(time);

  await page.getByText("Cancelar la cita").click();
  await page.getByRole("button", { name: "Sí, cancelar mi cita" }).click();
  await heading(page, "Cita cancelada");
  await expect(page.getByRole("link", { name: "Cambiar día u hora" })).toHaveCount(0);
});

test("two people want the same time: one gets it, the other keeps their details", async ({ browser }) => {
  const pages = await Promise.all([0, 1].map(async () => (await browser.newContext()).newPage()));
  for (const [i, page] of pages.entries()) {
    await toCalendar(page, [/Corte hombre/], /Profesional 1/);
    await hours(page).first().click();
    await page.getByRole("button", { name: /^Continuar/ }).click();
    await fillContact(page, `Persona ${i}`, `61200001${i}`);
  }
  await Promise.all(pages.map((page) => page.getByRole("button", { name: "Confirmar reserva" }).click()));
  const won = (page: Page) => page.getByRole("heading", { name: "Tu cita está confirmada" });
  const lost = (page: Page) => page.getByText("Esa hora se acaba de ocupar");
  for (const page of pages) await expect(won(page).or(lost(page))).toBeVisible();
  const results = await Promise.all(pages.map((page) => won(page).isVisible()));
  expect(results.filter(Boolean)).toHaveLength(1);

  const loser = pages[results.indexOf(false)]!;
  await hours(loser).first().click();
  await loser.getByRole("button", { name: /^Continuar/ }).click();
  await expect(loser.getByLabel("Nombre")).toHaveValue(/Persona/);
  await loser.getByRole("button", { name: "Confirmar reserva" }).click();
  await expect(won(loser)).toBeVisible();
  await Promise.all(pages.map((page) => page.context().close()));
});

test("back button, reload and week navigation behave", async ({ page }) => {
  await toCalendar(page, [/^Barba/]);
  await page.getByRole("button", { name: "Semana siguiente" }).click();
  await expect(page.getByRole("button", { name: "Semana anterior" })).toBeEnabled();
  await page.goBack();
  await heading(page, "¿Con quién?");
  await page.goForward();
  await heading(page, "¿Cuándo?");
  await page.reload();
  await heading(page, "¿Qué te hacemos?");
});

test("joins the waiting list", async ({ page }) => {
  await toCalendar(page, [/^Barba/]);
  await page.getByRole("button", { name: "Apuntarme a la lista de espera" }).click();
  await heading(page, "Lista de espera");
  await fillContact(page, "Eva Prueba", "612000003");
  await audit(page, "8-lista-espera");
  await page.getByRole("button", { name: "Apuntarme" }).click();
  await heading(page, "Te hemos apuntado");
});

test("explains itself while bookings are paused", async ({ page }) => {
  runSql("UPDATE settings SET value = json_set(value, '$.paused', json('true')) WHERE key = 'booking';", false);
  try {
    await page.goto("/reservar");
    await heading(page, "Ahora no aceptamos reservas online");
    await audit(page, "9-pausa");
  } finally {
    runSql("UPDATE settings SET value = json_set(value, '$.paused', json('false')) WHERE key = 'booking';", false);
  }
});

test("unknown links show a clear page", async ({ page }) => {
  expect((await page.goto(`/cita/${"x".repeat(43)}`))?.status()).toBe(404);
  await heading(page, "No encontramos esta página");
  await page.goto("/privacidad");
  await audit(page, "10-privacidad");
});

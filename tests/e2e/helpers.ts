import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";

const SHOTS = process.env.SCREENSHOT_DIR;

/** Checks accessibility and horizontal overflow; optionally saves a screenshot. */
export async function audit(page: Page, name: string) {
  // Half-finished colour transitions would be measured as low contrast.
  await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => null))));
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect.soft(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" | ")}`), name).toEqual([]);
  expect.soft(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${name}: overflow`).toBeLessThanOrEqual(0);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
}
export const heading = (page: Page, name: string | RegExp) => expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
export const hours = (page: Page) => page.getByRole("button", { name: /^\d\d:\d\d$/ });

export async function toCalendar(page: Page, services: RegExp[], staff = /Sin preferencia/) {
  await page.goto("/reservar");
  for (const name of services) await page.getByRole("checkbox", { name }).check();
  await page.getByRole("button", { name: "Continuar" }).click();
  await page.getByRole("radio", { name: staff }).check();
  await page.getByRole("button", { name: "Ver horas" }).click();
  await heading(page, "¿Cuándo?");
}
export async function fillContact(page: Page, name: string, phone: string) {
  await page.getByLabel("Nombre").fill(name);
  await page.getByLabel("Teléfono").fill(phone);
  await page.getByLabel("Email").fill(`${phone}@example.com`);
  await page.getByRole("checkbox", { name: /política de privacidad/ }).check();
}

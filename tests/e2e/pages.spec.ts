import { expect, test } from "@playwright/test";
import { audit, heading } from "./helpers";

// Read-only, so these run in parallel once the other tests have filled the agenda.
const SIZES = { movil: { width: 390, height: 844 }, tablet: { width: 820, height: 1180 }, escritorio: { width: 1280, height: 900 } };
const PATHS = [
  "", "calendario", "calendario?vista=semana", "calendario?vista=mes", "reservas?desde=2026-01-01", "reservas/nueva", "lista-espera", "eventos", "cierres",
  "clientes", "servicios", "servicios/tinte-raiz", "equipo", "equipo/profesional-1", "informes", "ajustes", "ajustes/usuarios", "ajustes/galeria", "ajustes/emails", "cuenta",
];
const PUBLIC = ["", "servicios", "equipo", "eventos", "contacto", "aviso-legal", "privacidad", "cookies"];
for (const [size, viewport] of Object.entries(SIZES)) {
  for (const path of PUBLIC) {
    test(`accessible and fits, ${size}: /${path}`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await page.goto(`/${path}`);
      await audit(page, `w-${size}-${path || "inicio"}`);
    });
  }
  for (const path of PATHS) {
    test(`accessible and fits, ${size}: /admin/${path}`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await page.goto(`/admin/${path}`);
      await audit(page, `p-${size}-${path.replace(/\W+/g, "-") || "inicio"}`);
    });
  }
  test(`accessible and fits, ${size}: appointment and customer`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto("/admin/reservas?desde=2026-01-01");
    await page.locator("main li a").first().click();
    await expect(page.getByRole("heading", { name: "Historial de cambios" })).toBeVisible();
    await audit(page, `p-${size}-cita`);
    if (size !== "escritorio") {
      await page.locator("summary", { hasText: "Menú" }).click();
      await page.getByRole("navigation", { name: "Panel" }).getByRole("link", { name: "Clientes" }).click();
    } else await page.goto("/admin/clientes");
    await heading(page, "Clientes");
    await page.locator("main li a").first().click();
    await expect(page.getByRole("heading", { name: "Fórmulas de color" })).toBeVisible();
    await audit(page, `p-${size}-cliente`);
  });
}

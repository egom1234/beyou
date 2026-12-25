import { expect, test } from "@playwright/test";
import { runSql } from "../../scripts/d1";
import { heading } from "./helpers";

const publish = (published: boolean) =>
  runSql(`INSERT INTO settings (key, value, updated_at) VALUES ('site', '${JSON.stringify({ published, legalName: "", taxId: "" })}', 0) ON CONFLICT (key) DO UPDATE SET value = excluded.value;`, false);
const robots = 'meta[name="robots"]';

test("menu, prices and booking are within reach on a phone", async ({ page, context }) => {
  await page.goto("/");
  await expect(page.getByText("Web en preparación")).toBeVisible();
  await expect(page.locator(robots)).toHaveAttribute("content", /noindex/);
  await page.locator("summary").click();
  await page.getByRole("navigation", { name: "Principal" }).getByRole("link", { name: "Servicios" }).click();
  await heading(page, "Servicios y precios");
  await expect(page.getByRole("listitem").filter({ hasText: "Corte mujer" })).toContainText("28 €");
  await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
  await expect(page.getByRole("banner").getByRole("link", { name: "Reservar" })).toBeInViewport();
  await page.getByRole("banner").getByRole("link", { name: "Reservar" }).click();
  await heading(page, /.+/);
  expect(await context.cookies()).toEqual([]); // the cookie policy says so
});

test("the map waits for permission", async ({ page }) => {
  const google: string[] = [];
  await page.route(/google/, (route) => { google.push(route.request().url()); return route.fulfill({ body: "mapa", contentType: "text/html" }); });
  await page.goto("/contacto");
  await expect(page.getByRole("link", { name: "Abrir en Google Maps" })).toHaveAttribute("href", /destination=.*Eiximenis/);
  await expect(page.getByRole("definition").filter({ hasText: "9:30 a 19:00" })).toBeVisible();
  await page.waitForLoadState("networkidle");
  expect(google).toEqual([]);
  await page.getByRole("button", { name: "Ver el mapa" }).click();
  await expect(page.frameLocator("iframe").getByText("mapa")).toBeVisible();
});

test("search engines get full details once published", async ({ page, request }) => {
  expect(await (await request.get("/sitemap.xml")).text()).not.toContain("<url>");
  publish(true);
  try {
    await page.goto("/");
    await expect(page.getByText("Web en preparación")).toHaveCount(0);
    await expect(page.locator(robots)).toHaveCount(0);
    await expect(page).toHaveTitle("Be you. | Peluquería en Parets del Vallès");
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", /^http:\/\/localhost:8799\/?$/);
    const image = (await page.locator('meta[property="og:image"]').getAttribute("content"))!;
    expect(image).toMatch(/^http:\/\/localhost:8799\//);
    expect((await request.get(image)).headers()["content-type"]).toBe("image/png");
    const salon = JSON.parse((await page.locator('script[type="application/ld+json"]').textContent())!);
    expect(salon).toMatchObject({
      "@type": "HairSalon", telephone: "+34651735956", address: { streetAddress: "Carrer de Francesc Eiximenis 26", postalCode: "08150", addressLocality: "Parets del Vallès" },
    });
    expect(salon.openingHoursSpecification[0]).toMatchObject({ dayOfWeek: "Tuesday", opens: "09:30", closes: "19:00" });
    const sitemap = await (await request.get("/sitemap.xml")).text();
    expect(sitemap).toContain("<loc>http://localhost:8799/servicios</loc>");
    expect(sitemap).not.toContain("/galeria"); // no photos yet
    expect((await request.get("/galeria")).status()).toBe(404);
    expect(await (await request.get("/robots.txt")).text()).toContain("Sitemap: http://localhost:8799/sitemap.xml");
  } finally {
    publish(false);
  }
});

test("pages carry security headers and nothing breaks them", async ({ page }) => {
  const problems: string[] = [];
  page.on("console", (message) => { if (message.type() === "error") problems.push(message.text()); });
  const response = await page.goto("/reservar");
  expect(response!.headers()).toMatchObject({ "x-content-type-options": "nosniff", "content-security-policy": expect.stringContaining("frame-ancestors 'none'") });
  await page.goto("/contacto");
  await page.goto("/admin/login");
  await page.waitForLoadState("networkidle");
  expect(problems).toEqual([]);
});

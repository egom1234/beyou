import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { type Browser, expect, type Page, test } from "@playwright/test";
import { runSql } from "../../scripts/d1";
import { audit, fillContact, heading, hours, toCalendar } from "./helpers";

const password = randomUUID();
const emailOf = (role: string) => `${role}-${password.slice(0, 8)}@example.com`; // new after every worker restart
const states: Record<string, Awaited<ReturnType<Awaited<ReturnType<Browser["newContext"]>>["storageState"]>>> = {};
const DESKTOP = { width: 1280, height: 900 };

test.beforeAll(async ({ browser }) => {
  for (const role of ["admin", "reception", "stylist"]) {
    execFileSync("npm", ["run", "admin:create"], { env: { ...process.env, ADMIN_NAME: `Prueba ${role}`, ADMIN_EMAIL: emailOf(role), ADMIN_PASSWORD: password } });
  }
  runSql(`UPDATE users SET role = 'reception' WHERE email = '${emailOf("reception")}'; UPDATE users SET role = 'stylist', staff_id = 'profesional-1' WHERE email = '${emailOf("stylist")}';`, false);
  for (const role of ["admin", "reception", "stylist"]) {
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.goto("/admin/login");
    await page.getByLabel("Email").fill(emailOf(role));
    await page.getByLabel("Contraseña").fill(password);
    await page.getByRole("button", { name: "Entrar" }).click();
    await heading(page, /^Hola/);
    states[role] = await context.storageState();
    await context.close();
  }
});
async function as(browser: Browser, role: string, viewport = DESKTOP): Promise<Page> {
  return (await browser.newContext({ storageState: states[role]!, viewport })).newPage();
}

/** Books on the public site and returns the date and time shown on the calendar. */
async function bookOnline(page: Page, name: string, phone: string) {
  await toCalendar(page, [/Corte hombre/], /Profesional 1/);
  await hours(page).first().click();
  await page.getByRole("button", { name: /^Continuar/ }).click();
  await fillContact(page, name, phone);
  await page.getByRole("button", { name: "Confirmar reserva" }).click();
  await heading(page, "Tu cita está confirmada");
}

test("book online, find it in the panel, drag it to another time and stylist, cancel it", async ({ page, browser }) => {
  await bookOnline(page, "Clara Arrastre", "613000001");
  const panel = await as(browser, "admin");
  await panel.goto("/admin/reservas?q=clara");
  await panel.getByRole("link", { name: /Clara Arrastre/ }).click();
  await heading(panel, "Clara Arrastre");
  const date = await panel.getByLabel("Fecha").inputValue();

  await panel.goto(`/admin/calendario?fecha=${date}`);
  const entry = panel.locator("[data-entry]", { hasText: "Clara Arrastre" });
  await entry.scrollIntoViewIfNeeded();
  const before = (await entry.textContent())!.slice(0, 5);
  const box = (await entry.boundingBox())!;
  const target = (await panel.locator('[data-column="profesional-2"]').boundingBox())!;
  await panel.mouse.move(box.x + 20, box.y + 10);
  await panel.mouse.down();
  await panel.mouse.move(target.x + 40, box.y + 60, { steps: 5 });
  await panel.mouse.move(target.x + 40, box.y + 10 + 84, { steps: 5 }); // one hour later
  await panel.mouse.up();
  const dialog = panel.getByRole("dialog", { name: "Mover cita" });
  await expect(dialog).toContainText("con Profesional 2");
  await dialog.getByRole("button", { name: "Mover cita" }).click();
  await expect(dialog).toBeHidden();
  const after = `${String(Number(before.slice(0, 2)) + 1).padStart(2, "0")}${before.slice(2)}`;
  await expect(panel.locator('[data-column="profesional-2"] [data-entry]', { hasText: "Clara Arrastre" })).toContainText(after);

  // The customer sees the change on their own link.
  await page.reload();
  await expect(page.locator("dd").first()).toContainText(after);
  await expect(page.getByText("Profesional 2")).toBeVisible();

  await panel.locator("[data-entry]", { hasText: "Clara Arrastre" }).click();
  await panel.getByRole("button", { name: "Cancelar cita" }).click();
  await panel.getByRole("button", { name: "Sí, cancelar cita" }).click();
  await expect(panel.getByText("Cancelada", { exact: true })).toBeVisible();
  await page.reload();
  await heading(page, "Cita cancelada");
  await panel.context().close();
});

test("on a phone, a long press drags and a quick swipe only scrolls", async ({ page, browser }) => {
  await bookOnline(page, "Tina Táctil", "613000004");
  const context = await browser.newContext({ storageState: states.admin!, viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const panel = await context.newPage();
  await panel.goto("/admin/reservas?q=tina");
  await panel.getByRole("link", { name: /Tina Táctil/ }).click();
  const date = await panel.getByLabel("Fecha").inputValue();
  await panel.goto(`/admin/calendario?fecha=${date}`);
  await audit(panel, "p-movil-calendario-con-citas");
  const entry = panel.locator("[data-entry]", { hasText: "Tina Táctil" });
  await entry.evaluate((node) => node.scrollIntoView({ block: "center" }));
  const dialog = panel.getByRole("dialog", { name: "Mover cita" });
  const touch = await context.newCDPSession(panel);
  const drag = async (holdMs: number) => {
    const box = (await entry.boundingBox())!;
    const x = box.x + 20, y = box.y + 10;
    const send = (type: "touchStart" | "touchMove" | "touchEnd", dy: number) =>
      touch.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y: y + dy }] });
    await send("touchStart", 0);
    await panel.waitForTimeout(holdMs);
    for (const dy of [20, 45, 70, 84]) await send("touchMove", dy);
    await send("touchEnd", 0);
  };
  await drag(0);
  await panel.waitForTimeout(500);
  await expect(dialog).toBeHidden();
  await entry.evaluate((node) => node.scrollIntoView({ block: "center" }));
  await drag(600);
  await expect(dialog).toContainText("Tina Táctil");
  await dialog.getByRole("button", { name: "Dejar como estaba" }).click();
  await context.close();
});

test("reception creates an appointment outside hours for a new customer", async ({ browser }) => {
  const page = await as(browser, "reception");
  await page.goto("/admin/reservas/nueva");
  await page.getByRole("button", { name: "Cliente nuevo" }).click();
  await page.getByLabel("Nombre").fill("Dora Teléfono");
  await page.getByLabel("Teléfono").fill("613000002");
  await page.getByRole("checkbox", { name: /Corte mujer/ }).check();
  await page.getByLabel("Profesional").selectOption({ label: "Profesional 2" });
  await page.getByRole("button", { name: "Ver huecos libres" }).click();
  await hours(page).first().click();
  await expect(page.getByLabel("Hora")).not.toHaveValue("");
  await page.getByLabel("Hora").fill("21:00");
  await page.getByRole("button", { name: "Crear cita" }).click();
  await expect(page.locator("form").getByRole("alert")).toContainText("fuera del horario");
  await page.getByRole("checkbox", { name: "Guardar igualmente" }).check();
  await page.getByRole("button", { name: "Crear cita" }).click();
  await heading(page, "Dora Teléfono");

  await page.getByRole("button", { name: "Completar" }).click();
  await expect(page.getByText("Completada", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Ficha del cliente" }).click();
  await expect(page.locator("dl").first()).toContainText("28 €");
  await page.getByLabel("Fórmula nueva").fill("7.1 + 20 vol, 35 min");
  await page.getByRole("button", { name: "Añadir fórmula" }).click();
  await expect(page.getByText("7.1 + 20 vol, 35 min")).toBeVisible();
  await page.context().close();
});

test("closing a day asks about each appointment before saving", async ({ page, browser }) => {
  await bookOnline(page, "Eva Cierre", "613000003");
  const panel = await as(browser, "admin");
  await panel.goto("/admin/reservas?q=eva cierre");
  await panel.getByRole("link", { name: /Eva Cierre/ }).click();
  const date = await panel.getByLabel("Fecha").inputValue();
  await panel.goto("/admin/cierres");
  const form = panel.locator("form", { hasText: "Qué se cierra" });
  await form.getByLabel("Desde").fill(date);
  await form.getByLabel("Hasta (incluido)").fill(date);
  await form.getByRole("button", { name: "Cerrar" }).click();
  const question = form.getByRole("radiogroup", { name: /Eva Cierre/ });
  await expect(question).toBeVisible();
  await expect(form.getByRole("button", { name: /por decidir/ })).toBeDisabled();
  await audit(panel, "p-cierre-afectadas");
  for (const group of await form.getByRole("radiogroup").all()) await group.getByLabel("Mantener").check();
  await form.getByRole("button", { name: "Cerrar" }).click();
  await expect(form.getByRole("status")).toContainText("Cierre guardado");
  await page.reload();
  await heading(page, "Tu cita está confirmada");
  await panel.getByRole("button", { name: "Quitar" }).click();
  await panel.getByRole("button", { name: "Sí, continuar" }).click();
  await expect(panel.getByText("No hay cierres ni aperturas previstos.")).toBeVisible();

  await panel.getByRole("button", { name: "Pausar reservas" }).click();
  await expect(panel.getByRole("heading", { name: "Reservas online: en pausa" })).toBeVisible();
  await page.goto("/reservar");
  await heading(page, "Ahora no aceptamos reservas online");
  await panel.getByRole("button", { name: "Reactivar reservas" }).click();
  await expect(panel.getByRole("heading", { name: "Reservas online: abiertas" })).toBeVisible();
  await panel.context().close();
});

test("admin edits services, team, settings, users and gallery", async ({ browser }) => {
  const page = await as(browser, "admin");
  const saved = () => expect(page.getByRole("status").first()).toBeVisible();
  await page.goto("/admin/servicios/barba");
  await page.getByLabel("Precio (€)", { exact: true }).fill("13,50");
  await page.getByRole("button", { name: "Guardar servicio" }).click();
  await saved();
  await page.goto("/admin/servicios");
  await expect(page.getByRole("link", { name: /^Barba/ })).toContainText("13,50 €");

  await page.goto("/admin/equipo/profesional-2");
  await page.getByLabel("Nombre").fill("Marta");
  await page.getByRole("button", { name: "Añadir tramo al lunes" }).first().click();
  await page.getByLabel("Lunes, desde").fill("10:00");
  await page.getByLabel("Lunes, hasta").fill("14:00");
  await page.getByRole("button", { name: "Guardar ficha" }).click();
  await saved();
  await page.reload();
  await heading(page, "Marta");
  const portrait = page.locator("section", { has: page.getByRole("heading", { name: "Foto" }) });
  await portrait.getByLabel("Foto").setInputFiles("IMG_3203.jpg");
  await portrait.getByRole("button", { name: "Subir foto" }).click();
  await expect(page.getByRole("img", { name: "Foto de Marta" })).toBeVisible();
  await expect(page.getByLabel("Lunes, hasta")).toHaveValue("14:00");

  await page.goto("/admin/ajustes");
  await page.getByLabel("Email").fill("no-es-un-email");
  await page.getByRole("button", { name: "Guardar negocio" }).click();
  await expect(page.getByRole("alert").first()).toContainText("email no es válido");
  await page.getByLabel("Antelación máxima (días)").fill("90");
  await page.getByRole("button", { name: "Guardar reservas" }).click();
  await saved();

  await page.getByLabel("Titular").fill("Titular de prueba");
  await page.getByRole("button", { name: "Guardar web" }).click();
  await expect(page.locator("section", { hasText: "Web y datos legales" }).getByRole("status")).toBeVisible();
  await page.goto("/aviso-legal");
  await expect(page.getByText("Titular: Titular de prueba")).toBeVisible();

  await page.goto("/admin/ajustes/galeria");
  await page.getByLabel("Foto").setInputFiles("IMG_3203.jpg");
  await page.getByLabel("Descripción").fill("Logo de prueba");
  await page.getByRole("button", { name: "Subir foto" }).click();
  const photo = page.getByRole("img", { name: "Logo de prueba" });
  await expect(photo).toBeVisible();
  expect(await photo.evaluate((img: HTMLImageElement) => img.decode().then(() => img.naturalWidth))).toBe(1206);
  await audit(page, "p-galeria");
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Trabajos" })).toBeVisible();
  await page.getByRole("navigation", { name: "Principal" }).getByRole("link", { name: "Galería" }).click();
  await heading(page, "Galería");
  await expect(page.getByRole("img", { name: "Logo de prueba" })).toBeVisible();
  await audit(page, "w-galeria");
  await page.goto("/admin/ajustes/galeria");
  await page.getByRole("button", { name: "Borrar" }).click();
  await page.getByRole("button", { name: "Sí, borrar" }).click();
  await expect(photo).toHaveCount(0);

  await page.goto("/admin/ajustes/usuarios");
  const form = page.locator("section", { hasText: "Nuevo usuario" });
  await form.getByLabel("Nombre").fill("Nuria");
  await form.getByLabel("Email").fill("nuria@example.com");
  await form.getByLabel("Contraseña").fill("clave-de-nuria-1");
  await form.getByRole("button", { name: "Crear usuario" }).click();
  await expect(page.getByText("nuria@example.com")).toBeVisible();
  await page.context().close();
});

test("each role reaches only its own pages", async ({ browser }) => {
  const adminPages = ["cierres", "servicios", "servicios/barba", "equipo", "equipo/profesional-1", "informes", "ajustes", "ajustes/usuarios", "ajustes/galeria", "ajustes/emails"];
  const sharedPages = ["clientes", "lista-espera", "eventos", "reservas/nueva"];
  for (const [role, blocked] of [["reception", adminPages], ["stylist", [...adminPages, ...sharedPages]]] as const) {
    const page = await as(browser, role);
    for (const path of blocked) {
      await page.goto(`/admin/${path}`);
      await expect(page, `${role}: ${path}`).toHaveURL(/\/admin$/);
    }
    await expect(page.getByRole("navigation", { name: "Panel" }).getByRole("link", { name: "Ajustes" })).toHaveCount(0);
    expect((await page.request.get("/admin/clientes/exportar")).status()).toBe(role === "reception" ? 200 : 403);
    await page.context().close();
  }
  const anonymous = await browser.newContext();
  expect((await anonymous.request.get("/admin/clientes/exportar")).status()).toBe(403);
  await anonymous.close();
});

test("changing your password signs you out", async ({ browser }) => {
  const page = await as(browser, "stylist");
  await page.goto("/admin/cuenta");
  await page.getByLabel("Contraseña actual").fill("equivocada");
  await page.getByLabel("Contraseña nueva").fill("otra-clave-segura");
  await page.getByRole("button", { name: "Cambiar contraseña" }).click();
  await expect(page.getByRole("alert").first()).toContainText("no es correcta");
  await page.getByLabel("Contraseña actual").fill(password);
  await page.getByRole("button", { name: "Cambiar contraseña" }).click();
  await expect(page).toHaveURL(/\/admin\/login$/);
  await page.context().close();
});

test("a wedding request reaches the panel and is answered", async ({ page, browser }) => {
  await page.goto("/contacto");
  await page.getByRole("link", { name: "Contarnos tu evento" }).click();
  await heading(page, "Bodas y eventos");
  await page.getByLabel(/Personas/).fill("muchas");
  await page.getByRole("button", { name: "Enviar petición" }).click();
  await expect(page.getByText("Elige el tipo de evento.")).toBeVisible();
  await expect(page.getByText("Escribe un número, por ejemplo 4.")).toBeVisible();
  await expect(page.getByText("Escribe tu nombre.")).toBeVisible();
  await expect(page.getByLabel("Tipo de evento")).toBeFocused();
  await audit(page, "w-eventos-errores");

  await page.getByLabel("Tipo de evento").selectOption("Boda");
  await page.getByLabel(/Fecha/).fill("2030-06-15");
  await page.getByLabel(/Personas/).fill("5");
  await page.getByLabel(/Lugar/).fill("Masía de prueba");
  await page.getByLabel(/Cuéntanos/).fill("Novia y cuatro invitadas");
  await fillContact(page, "Nora Novia", "613000009");
  await page.getByRole("button", { name: "Enviar petición" }).click();
  await expect(page.getByRole("heading", { name: "Hemos recibido tu petición" })).toBeFocused();
  await audit(page, "w-eventos-enviado");

  const panel = await as(browser, "reception");
  await panel.goto("/admin");
  await expect(panel.getByText("Hay 1 petición de evento sin responder.")).toBeVisible();
  await panel.getByRole("link", { name: "Ver eventos" }).click();
  await heading(panel, "Eventos");
  const row = panel.getByRole("listitem").filter({ hasText: "Nora Novia" });
  await expect(row).toContainText("Boda, sábado, 15 de junio de 2030 (sin responder)");
  await expect(row).toContainText("5 personas, en Masía de prueba");
  await audit(panel, "p-eventos");
  await row.getByRole("button", { name: "Ya he contactado" }).click();
  await expect(row).toContainText("(contactado)");
  await row.getByRole("button", { name: "Aceptado" }).click();
  await expect(panel.getByText("No hay peticiones pendientes.")).toBeVisible();
  await expect(panel.getByText("Peticiones terminadas (1)")).toBeVisible();
  await panel.context().close();
});

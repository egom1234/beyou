import { describe, expect, it } from "vitest";
import { type CalendarEvent, toIcs } from "@/lib/email/ics";
import { fill, PLACEHOLDERS, TEMPLATES, toHtml, unknownPlaceholders, type Values } from "@/lib/email/templates";

const values = { ...(Object.fromEntries(Object.keys(PLACEHOLDERS).map((k) => [k, `<${k}>`])) as Values), enlace: "https://example.com/cita/a?b=1&c=2" };

describe("templates", () => {
  it("only use fields that exist", () => {
    for (const { subject, body } of Object.values(TEMPLATES)) expect(unknownPlaceholders(subject + body)).toEqual([]);
    expect(unknownPlaceholders("Hola {nombre} {apellido} {constructor}")).toEqual(["{apellido}", "{constructor}"]);
  });
  it("escape customer details in HTML", () => {
    const html = toHtml("Hola, {nombre} <b>\n\n{enlace}", { ...values, nombre: '<script>"x"</script>' }, "https://example.com");
    expect(html).not.toContain("<script>");
    expect(html).not.toContain("<b>");
    expect(html).toContain('href="https://example.com/cita/a?b=1&#38;c=2"');
  });
  it("do not expand fields typed by a customer", () => {
    expect(fill("{nombre}", { ...values, nombre: "{enlace}" })).toBe("{enlace}");
  });
});

describe("calendar file", () => {
  const event: CalendarEvent = {
    id: "a1", start: Date.UTC(2027, 1, 2, 9), end: Date.UTC(2027, 1, 2, 10), title: "Cita en Be you.", location: "Carrer de Francesc Eiximenis 26, 08150 Parets del Vallès",
    description: "Corte; color\nCon Núria, enlace muy largo https://example.com/cita/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", sequence: 3, stamp: 0,
  };
  it("uses UTC, escapes text and folds long lines", () => {
    const ics = toIcs(event);
    expect(ics).toContain("DTSTART:20270202T090000Z\r\n");
    for (const line of ics.split("\r\n")) expect(Buffer.byteLength(line)).toBeLessThanOrEqual(75);
    expect(ics.replaceAll("\r\n ", "")).toContain("DESCRIPTION:Corte\\; color\\nCon Núria\\, enlace");
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
  });
  it("marks cancellations", () => {
    expect(toIcs({ ...event, cancelled: true })).toMatch(/METHOD:CANCEL[\s\S]*STATUS:CANCELLED/);
  });
});

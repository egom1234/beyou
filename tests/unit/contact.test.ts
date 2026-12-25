import { expect, it } from "vitest";
import { contactSchema, normalizePhone } from "@/lib/booking/contact";
import { formatDuration, formatPrice, isMorning } from "@/lib/booking/format";

it.each([
  ["651 735 956", "+34651735956"], ["+34 651-735-956", "+34651735956"], ["0034651735956", "+34651735956"],
  ["+33 6 12 34 56 78", "+33612345678"], ["123456789", null], ["+34 123", null], ["hola", null], ["", null],
])("normalizes %s", (input, expected) => expect(normalizePhone(input)).toBe(expected));

it("requires privacy, but not marketing", () => {
  const contact = { name: "Ana", phone: "651735956", email: " ANA@Example.com ", notes: "", privacy: true as const, marketing: false };
  expect(contactSchema.parse(contact).email).toBe("ana@example.com");
  expect(contactSchema.safeParse({ ...contact, privacy: false }).success).toBe(false);
});

it("formats prices, durations and the salon's clock", () => {
  expect(formatPrice(4500, true)).toMatch(/^desde 45\s€$/);
  expect(formatPrice(1250)).toMatch(/^12,50\s€$/);
  expect([formatDuration(95), formatDuration(60), formatDuration(45)]).toEqual(["1 h 35 min", "1 h", "45 min"]);
  expect(isMorning(Date.UTC(2027, 1, 2, 12, 45))).toBe(true); // 13:45 in Madrid
  expect(isMorning(Date.UTC(2027, 1, 2, 13))).toBe(false);
});

it("rejects links in the name, which appears in emails", () => {
  const input = { phone: "612345678", email: "ana@example.com", notes: "", privacy: true as const, marketing: false };
  for (const name of ["Mira https://example.com", "WWW.example.com"]) expect(contactSchema.safeParse({ ...input, name }).success).toBe(false);
  expect(contactSchema.safeParse({ ...input, name: "M. Àngels O'Neill-Puig" }).success).toBe(true);
});

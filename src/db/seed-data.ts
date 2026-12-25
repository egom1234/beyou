import { bookingSettings, businessSettings } from "../lib/settings/schema";

type Value = string | number | null;
type Row = Record<string, Value>;

export function quote(value: Value): string {
  if (value === null) return "NULL";
  return typeof value === "number" ? String(value) : `'${value.replaceAll("'", "''")}'`;
}

/** INSERT OR IGNORE with fixed ids: running it again never overwrites panel edits. */
function insert(table: string, rows: Row[]): string[] {
  return rows.map((row) =>
    `INSERT OR IGNORE INTO ${table} (${Object.keys(row).join(", ")}) VALUES (${Object.values(row).map(quote).join(", ")});`);
}

const categories = ["Corte y peinado", "Color", "Tratamientos", "Barba"];

type Phase = ["active" | "wait", number];
type ServiceSeed = {
  id: string; category: number; name: string; description: string; euros: number; from?: boolean;
  cleanup?: number; phases: Phase[]; allergy?: boolean; longHair?: { euros: number; minutes: number };
};
// PROVISIONAL: prices and durations are examples until the salon confirms them.
const services: ServiceSeed[] = [
  { id: "corte-mujer", category: 0, name: "Corte mujer", description: "Lavado, corte y acabado.", euros: 28, phases: [["active", 45]], cleanup: 5, longHair: { euros: 5, minutes: 15 } },
  { id: "corte-hombre", category: 0, name: "Corte hombre", description: "Corte a máquina o tijera.", euros: 16, phases: [["active", 30]], cleanup: 5 },
  { id: "corte-infantil", category: 0, name: "Corte infantil", description: "Para niños y niñas.", euros: 13, phases: [["active", 30]], cleanup: 5 },
  { id: "lavar-peinar", category: 0, name: "Lavar y peinar", description: "Lavado y peinado a tu gusto.", euros: 20, phases: [["active", 40]], cleanup: 5, longHair: { euros: 5, minutes: 10 } },
  { id: "recogido", category: 0, name: "Recogido / evento", description: "Peinado para bodas y ocasiones especiales.", euros: 45, from: true, phases: [["active", 60]], cleanup: 5 },
  { id: "tinte-raiz", category: 1, name: "Tinte raíz", description: "Color en la raíz.", euros: 32, phases: [["active", 30], ["wait", 35], ["active", 30]], cleanup: 5, allergy: true },
  { id: "tinte-completo", category: 1, name: "Tinte completo", description: "Color de raíz a puntas.", euros: 45, from: true, phases: [["active", 40], ["wait", 35], ["active", 30]], cleanup: 5, allergy: true, longHair: { euros: 10, minutes: 15 } },
  { id: "mechas-balayage", category: 1, name: "Mechas / balayage", description: "Aclarado personalizado con acabado natural.", euros: 80, from: true, phases: [["active", 75], ["wait", 40], ["active", 45]], cleanup: 10, allergy: true, longHair: { euros: 20, minutes: 30 } },
  { id: "matiz", category: 1, name: "Matiz", description: "Ajuste de tono y brillo.", euros: 20, phases: [["active", 15], ["wait", 15], ["active", 15]], cleanup: 5, allergy: true },
  { id: "hidratacion", category: 2, name: "Tratamiento de hidratación", description: "Hidratación para el cabello seco.", euros: 25, phases: [["active", 15], ["wait", 15], ["active", 15]], cleanup: 5 },
  { id: "keratina", category: 2, name: "Alisado de keratina", description: "Alisado y control del encrespamiento.", euros: 120, from: true, phases: [["active", 60], ["wait", 30], ["active", 60]], cleanup: 10, longHair: { euros: 30, minutes: 30 } },
  { id: "barba", category: 3, name: "Barba", description: "Perfilado y arreglo de barba.", euros: 12, phases: [["active", 20]], cleanup: 5 },
];

// PROVISIONAL: Tuesday to Friday 9:30-19:00, Saturday 9:00-14:00.
const week = [2, 3, 4, 5].map((weekday) => ({ weekday, start: 570, end: 1140 })).concat({ weekday: 6, start: 540, end: 840 });
const staff = ["profesional-1", "profesional-2"];

// National and Catalan holidays. Check them against the official calendar each
// year; the two local holidays of Parets del Vallès are still to be confirmed.
const holidays: [string, string, "national" | "catalonia"][] = [
  ["2026-12-25", "Navidad", "national"],
  ["2026-12-26", "Sant Esteve", "catalonia"],
  ["2027-01-01", "Año Nuevo", "national"],
  ["2027-01-06", "Reyes", "national"],
  ["2027-03-26", "Viernes Santo", "national"],
  ["2027-03-29", "Lunes de Pascua", "catalonia"],
  ["2027-05-01", "Fiesta del Trabajo", "national"],
  ["2027-06-24", "Sant Joan", "catalonia"],
  ["2027-08-15", "La Asunción", "national"],
  ["2027-09-11", "Diada de Catalunya", "catalonia"],
  ["2027-10-12", "Fiesta Nacional", "national"],
  ["2027-11-01", "Todos los Santos", "national"],
  ["2027-12-06", "Día de la Constitución", "national"],
  ["2027-12-08", "La Inmaculada", "national"],
  ["2027-12-25", "Navidad", "national"],
  ["2027-12-26", "Sant Esteve", "catalonia"],
];

export function seedStatements(): string[] {
  return [
    ...insert("settings", [
      { key: "booking", value: JSON.stringify(bookingSettings.parse({})) },
      { key: "business", value: JSON.stringify(businessSettings.parse({})) },
    ]),
    ...insert("service_categories", categories.map((name, i) => ({ id: `categoria-${i + 1}`, name, sort_order: i }))),
    ...insert("services", services.map((s, i) => ({
      id: s.id, category_id: `categoria-${s.category + 1}`, name: s.name, description: s.description,
      price_cents: s.euros * 100, price_type: s.from ? "from" : "fixed", cleanup_min: s.cleanup ?? 0,
      release_during_wait: s.phases.some(([kind]) => kind === "wait") ? 1 : 0,
      allergy_notice: s.allergy ? 1 : 0, provisional: 1, sort_order: i,
    }))),
    ...insert("service_phases", services.flatMap((s) => s.phases.map(([kind, minutes], i) => ({
      id: `${s.id}-fase-${i + 1}`, service_id: s.id, position: i, kind, duration_min: minutes,
    })))),
    ...insert("service_extras", services.flatMap((s) => s.longHair ? [{
      id: `${s.id}-pelo-largo`, service_id: s.id, name: "Pelo largo", price_cents: s.longHair.euros * 100, extra_min: s.longHair.minutes,
    }] : [])),
    ...insert("staff", staff.map((id, i) => ({
      id, name: `Profesional ${i + 1}`, color: ["#8a7566", "#5f7468"][i] ?? "#8a7566", provisional: 1, sort_order: i,
    }))),
    ...insert("staff_services", staff.flatMap((staffId) => services.map((s) => ({ staff_id: staffId, service_id: s.id })))),
    ...insert("salon_hours", week.map((d) => ({ id: `salon-${d.weekday}`, weekday: d.weekday, start_min: d.start, end_min: d.end }))),
    ...insert("staff_shifts", staff.flatMap((staffId) => week.map((d) => ({
      id: `${staffId}-turno-${d.weekday}`, weekday: d.weekday, start_min: d.start, end_min: d.end, staff_id: staffId,
    })))),
    ...insert("staff_breaks", staff.flatMap((staffId, i) => week.filter((d) => d.weekday !== 6).map((d) => ({
      id: `${staffId}-descanso-${d.weekday}`, weekday: d.weekday, start_min: 810 + i * 60, end_min: 870 + i * 60, staff_id: staffId,
    })))),
    ...insert("holidays", holidays.map(([date, name, scope]) => ({ date, name, scope, closed: 1 }))),
  ];
}

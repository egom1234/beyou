/** Emails for customers. The salon can edit the text in the panel. */
export const TEMPLATES = {
  confirmation: {
    name: "Cita confirmada",
    subject: "Tu cita en {negocio} el {fecha}",
    body: "Hola, {nombre}:\n\nTu cita está confirmada. Te esperamos el {fecha} a las {hora}.\n\nServicios: {servicios}\nCon: {profesional}\nPrecio: {precio}\nDirección: {direccion}\n\nPara cambiarla o cancelarla, usa este enlace:\n\n{enlace}\n\nSi tienes cualquier duda, llámanos al {telefono}.",
  },
  pending: {
    name: "Cita pendiente de confirmar",
    subject: "Hemos recibido tu petición de cita en {negocio}",
    body: "Hola, {nombre}:\n\nHemos recibido tu petición para el {fecha} a las {hora}. La revisaremos y te escribiremos para confirmarla.\n\nServicios: {servicios}\nCon: {profesional}\nPrecio: {precio}\n\nPuedes verla o cancelarla aquí:\n\n{enlace}",
  },
  rescheduled: {
    name: "Cita cambiada",
    subject: "Tu cita en {negocio} ha cambiado: {fecha}, {hora}",
    body: "Hola, {nombre}:\n\nTu cita ha cambiado. Ahora es el {fecha} a las {hora}.\n\nServicios: {servicios}\nCon: {profesional}\nPrecio: {precio}\n\nSi no te va bien, puedes cambiarla o cancelarla aquí:\n\n{enlace}\n\nO llámanos al {telefono}.",
  },
  cancelled: {
    name: "Cita cancelada",
    subject: "Tu cita en {negocio} se ha cancelado",
    body: "Hola, {nombre}:\n\nTu cita del {fecha} a las {hora} se ha cancelado.\n\nSi quieres otra hora, resérvala en nuestra web o llámanos al {telefono}.",
  },
  reminder: {
    name: "Recordatorio (24 horas antes)",
    subject: "Recordatorio: {fecha} a las {hora}, tu cita en {negocio}",
    body: "Hola, {nombre}:\n\nTe recordamos tu cita del {fecha} a las {hora}.\n\nServicios: {servicios}\nCon: {profesional}\nDirección: {direccion}\n\nLos detalles están aquí:\n\n{enlace}\n\nSi no puedes venir, avísanos cuanto antes en el {telefono}.",
  },
} as const;
export type TemplateKey = keyof typeof TEMPLATES;
export const TEMPLATE_KEYS = Object.keys(TEMPLATES) as TemplateKey[];

/** Notices for the salon about what customers do online. Their text is fixed. */
export const SALON_NOTICES = {
  "salon-new": "Cita nueva por la web", "salon-moved": "Cita cambiada por la web", "salon-cancelled": "Cita cancelada por la web",
  "salon-event": "Petición de evento por la web",
} as const;
export type SalonNotice = keyof typeof SALON_NOTICES;
export type EmailKind = TemplateKey | SalonNotice;

export const PLACEHOLDERS = {
  nombre: "Nombre del cliente", fecha: "Día de la cita", hora: "Hora", servicios: "Servicios", profesional: "Quién le atiende", precio: "Precio",
  negocio: "Nombre del salón", direccion: "Dirección", telefono: "Teléfono del salón", enlace: "Enlace para ver, cambiar o cancelar",
} as const;
export type Values = Record<keyof typeof PLACEHOLDERS, string>;

export function unknownPlaceholders(text: string): string[] {
  return [...new Set([...text.matchAll(/\{([^{}]*)\}/g)].filter(([, key]) => !Object.hasOwn(PLACEHOLDERS, key!)).map(([whole]) => whole))];
}
export function fill(text: string, values: Values): string {
  return text.replace(/\{(\w+)\}/g, (whole, key: string) => Object.hasOwn(values, key) ? values[key as keyof Values] : whole);
}

const escape = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** A paragraph holding only {enlace} becomes a button. */
export function toHtml(body: string, values: Values, siteUrl: string): string {
  const paragraphs = body.split(/\n{2,}/).map((paragraph) => {
    if (paragraph.trim() === "{enlace}") {
      return `<p style="margin:24px 0"><a href="${escape(values.enlace)}" style="display:inline-block;background:#171412;color:#fbfaf8;padding:14px 24px;border-radius:4px;text-decoration:none">Ver mi cita</a></p>`;
    }
    return `<p style="margin:0 0 16px">${escape(fill(paragraph, values)).replaceAll("\n", "<br>")}</p>`;
  });
  return `<!doctype html><html lang="es"><body style="margin:0;background:#f7f5f1"><div style="max-width:560px;margin:0 auto;padding:32px 24px;font:16px/1.6 Helvetica,Arial,sans-serif;color:#171412;background:#ffffff"><img src="${escape(siteUrl)}/logo-email.png" width="160" alt="${escape(values.negocio)}" style="display:block;margin:0 0 32px">${paragraphs.join("")}</div></body></html>`;
}

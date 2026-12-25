import type { Metadata } from "next";
import { getDb } from "@/db/client";
import { getSettings } from "@/lib/settings";

export const metadata: Metadata = { title: "Política de privacidad", robots: { index: false } };

export default async function PrivacyPage() {
  const business = await getSettings(await getDb(), "business");
  return (
    <article className="mx-auto w-full max-w-2xl space-y-4 px-5 py-12 leading-relaxed [&_h2]:pt-6 [&_h2]:text-2xl">
      <h1 className="text-4xl">Política de privacidad</h1>
      <p role="note" className="border-l-4 border-accent bg-card p-4">
        Plantilla pendiente de revisión legal. Faltan el titular, su NIF y el email de contacto.
      </p>
      <h2>Quién trata tus datos</h2>
      <p>{business.name} Dirección: {business.street}, {business.postalCode} {business.city}. Teléfono: {business.phone}. Titular y NIF: [pendiente].</p>
      <h2>Qué datos pedimos y para qué</h2>
      <p>Nombre, teléfono, email y las notas que quieras añadir. Los usamos para gestionar tu cita o tu petición en la lista de espera. No nos envíes datos de salud.</p>
      <p>Solo te enviaremos novedades si marcas esa casilla. Puedes retirar ese permiso cuando quieras.</p>
      <h2>Base legal y conservación</h2>
      <p>Tratamos los datos de la cita para prestarte el servicio que pides y las novedades con tu consentimiento. Plazo de conservación: [pendiente].</p>
      <h2>Quién más los recibe</h2>
      <p>Proveedores técnicos que alojan la web y envían los emails. Lista y garantías: [pendiente].</p>
      <h2>Tus derechos</h2>
      <p>Puedes pedir acceso, corrección, supresión, oposición, limitación o portabilidad en el teléfono del salón. También puedes reclamar ante la Agencia Española de Protección de Datos.</p>
    </article>
  );
}

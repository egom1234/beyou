import type { Metadata } from "next";
import Link from "next/link";
import { Holder, LegalPage } from "@/components/site/page";
import { loadSite } from "@/lib/site";

export const metadata: Metadata = { title: "Política de privacidad", robots: { index: false } };

// When this text changes, update PRIVACY_VERSION.
export default async function PrivacyPage() {
  const site = await loadSite();
  return (
    <LegalPage title="Política de privacidad" site={site}>
      <h2>Quién trata tus datos</h2>
      <Holder site={site} />
      <h2>Qué datos pedimos y para qué</h2>
      <p>Nombre, teléfono, email y las notas que quieras añadir. Los usamos para gestionar tu cita o tu petición en la lista de espera, y para enviarte los avisos sobre ella. Si nos escribes por una boda u otro evento, también pedimos el tipo de evento y, si quieres, la fecha, el lugar y cuántas personas sois, para responderte. No nos envíes datos de salud.</p>
      <p>Solo te enviaremos novedades si marcas esa casilla. Puedes retirar ese permiso cuando quieras.</p>
      <p>Para evitar abusos, guardamos durante poco tiempo un registro de intentos de reserva.</p>
      <h2>Base legal y conservación</h2>
      <p>Tratamos los datos de la cita o del evento para prestarte el servicio que pides o responder a tu petición, las novedades con tu consentimiento y los registros de seguridad por nuestro interés legítimo en proteger la web. Plazo de conservación de tu ficha: [pendiente].</p>
      <h2>Quién más los recibe</h2>
      <p>Cloudflare aloja la web y sus datos, y Resend envía los emails. Pueden tratar datos fuera de la Unión Europea; garantías aplicables: [pendiente]. No vendemos tus datos.</p>
      <h2>Tus derechos</h2>
      <p>Puedes pedir acceso, corrección, supresión, oposición, limitación o portabilidad con los datos de contacto de arriba. También puedes reclamar ante la <a href="https://www.aepd.es">Agencia Española de Protección de Datos</a>.</p>
      <p>Consulta también la <Link href="/cookies">política de cookies</Link>.</p>
    </LegalPage>
  );
}

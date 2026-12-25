import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage } from "@/components/site/page";
import { loadSite } from "@/lib/site";

export const metadata: Metadata = { title: "Política de cookies", robots: { index: false } };

export default async function CookiesPage() {
  return (
    <LegalPage title="Política de cookies" site={await loadSite()}>
      <p>Esta web no usa cookies de publicidad ni de análisis. Por eso no te pedimos permiso al entrar.</p>
      <h2>Cookies del panel</h2>
      <p>El personal del salón usa cookies técnicas para iniciar sesión. Quien solo visita la web o reserva no las recibe.</p>
      <h2>Mapa de Google</h2>
      <p>El mapa de <Link href="/contacto">Contacto</Link> solo se carga si pulsas «Ver el mapa». A partir de ese momento, Google puede guardar cookies según su <a href="https://policies.google.com/privacy?hl=es">política de privacidad</a>.</p>
      <h2>Protección contra robots</h2>
      <p>Al reservar, podemos usar Cloudflare Turnstile para comprobar que no eres un programa automático. Es una medida de seguridad.</p>
      <h2>Cómo borrarlas</h2>
      <p>Puedes borrar o bloquear las cookies en los ajustes de tu navegador.</p>
    </LegalPage>
  );
}

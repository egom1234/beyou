import type { Metadata } from "next";
import Link from "next/link";
import { Holder, LegalPage } from "@/components/site/page";
import { loadSite } from "@/lib/site";

export const metadata: Metadata = { title: "Aviso legal", robots: { index: false } };

export default async function LegalNoticePage() {
  const site = await loadSite();
  return (
    <LegalPage title="Aviso legal" site={site}>
      <h2>Quién está detrás de esta web</h2>
      <Holder site={site} />
      <h2>Para qué sirve</h2>
      <p>Esta web informa sobre los servicios del salón y permite pedir, cambiar y cancelar citas.</p>
      <h2>Citas y precios</h2>
      <p>Los precios se muestran en euros con impuestos incluidos. Cuando un precio indica «desde», el importe final depende del trabajo y te lo confirmaremos en el salón antes de empezar.</p>
      <p>Puedes cancelar o cambiar tu cita desde el enlace que recibes al reservar, dentro del plazo que indica. Después, llámanos.</p>
      <h2>Contenidos</h2>
      <p>El logotipo, los textos y las fotos de esta web no pueden usarse sin permiso de su titular.</p>
      <h2>Enlaces a otras webs</h2>
      <p>Enlazamos a servicios como Google Maps, WhatsApp e Instagram, que tienen sus propias condiciones.</p>
      <h2>Ley aplicable</h2>
      <p>Se aplica la ley española. Si contratas como consumidor, mantienes los derechos que te da la ley de tu lugar de residencia.</p>
      <p>Consulta también la <Link href="/privacidad">política de privacidad</Link> y la <Link href="/cookies">política de cookies</Link>.</p>
    </LegalPage>
  );
}

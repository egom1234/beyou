import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main className="mx-auto w-full max-w-2xl px-5 py-20">
      <h1 className="text-4xl">No encontramos esta página</h1>
      <p className="mt-3">Si buscabas tu cita, comprueba que el enlace esté completo.</p>
      <Button asChild size="touch" className="mt-8"><Link href="/">Ir al inicio</Link></Button>
    </main>
  );
}

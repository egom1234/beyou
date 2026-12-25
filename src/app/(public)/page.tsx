import Link from "next/link";
import { Logo } from "@/components/site/logo";
import { Button } from "@/components/ui/button";

export default function HomePage() {
  return (
    <section className="mx-auto flex w-full max-w-5xl flex-1 flex-col justify-center px-5 py-20">
      <h1>
        <Logo className="h-auto w-full max-w-2xl" />
        <span className="sr-only">, peluquería en Parets del Vallès</span>
      </h1>
      <p className="mt-10 max-w-md text-lg">Peluquería en Parets del Vallès. Elige servicio, profesional y hora, y reserva sin crear una cuenta.</p>
      <Button asChild size="touch" className="mt-8 self-start"><Link href="/reservar">Reservar cita</Link></Button>
    </section>
  );
}

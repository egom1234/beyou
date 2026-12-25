import type { Metadata } from "next";
import { signOut } from "@/lib/auth";
import { requireActor } from "@/lib/auth/actor";

export const metadata: Metadata = { title: "Panel", robots: { index: false } };

const ROLE_NAMES = { admin: "Administrador", reception: "Recepción", stylist: "Profesional" };

async function logout() {
  "use server";
  await signOut({ redirectTo: "/admin/login" });
}

export default async function AdminPage() {
  const actor = await requireActor();
  return (
    <main className="mx-auto w-full max-w-3xl px-6 py-12">
      <h1 className="font-serif text-4xl">Hola, {actor.name}</h1>
      <p className="mt-2">Rol: {ROLE_NAMES[actor.role]}</p>
      <form action={logout} className="mt-8">
        <button className="rounded border border-stone-950 px-4 py-3">Cerrar sesión</button>
      </form>
    </main>
  );
}

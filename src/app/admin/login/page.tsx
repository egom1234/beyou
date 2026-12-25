import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getActor } from "@/lib/auth/actor";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Acceso al panel", robots: { index: false } };

export default async function LoginPage() {
  if (await getActor()) redirect("/admin");
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-sm flex-col justify-center px-6 py-12">
      <p className="font-serif text-4xl">Be you.</p>
      <h1 className="mt-3 text-lg">Acceso al panel</h1>
      <LoginForm />
    </main>
  );
}

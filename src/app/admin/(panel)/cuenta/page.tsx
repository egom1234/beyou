import type { Metadata } from "next";
import { ActionForm } from "@/components/panel/action-form";
import { Card, Field, PageTitle, TextInput } from "@/components/panel/ui";
import { requireActor } from "@/lib/auth/actor";
import { changePassword } from "../config-actions";

export const metadata: Metadata = { title: "Mi cuenta" };

export default async function AccountPage() {
  const actor = await requireActor();
  return (
    <div className="max-w-xl">
      <PageTitle>Mi cuenta</PageTitle>
      <p className="mb-6">{actor.name}, {actor.email}</p>
      <Card title="Cambiar contraseña">
        <ActionForm action={changePassword} submitLabel="Cambiar contraseña">
          <Field label="Contraseña actual"><TextInput name="current" type="password" autoComplete="current-password" required /></Field>
          <Field label="Contraseña nueva" hint="Mínimo 12 caracteres. Tendrás que volver a entrar."><TextInput name="next" type="password" autoComplete="new-password" minLength={12} required /></Field>
        </ActionForm>
      </Card>
    </div>
  );
}

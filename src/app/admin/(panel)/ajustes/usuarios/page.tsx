import type { Metadata } from "next";
import { ActionForm } from "@/components/panel/action-form";
import { Card, Check, Field, PageTitle, Select, TextInput } from "@/components/panel/ui";
import { getDb } from "@/db/client";
import { requirePage } from "@/lib/auth/actor";
import { listStaff } from "@/lib/panel/team";
import { listUsers } from "@/lib/panel/users";
import { saveUser } from "../../config-actions";

export const metadata: Metadata = { title: "Usuarios" };
const ROLES = { admin: "Administrador: todo", reception: "Recepción: agenda y clientes", stylist: "Profesional: solo su agenda" };

export default async function UsersPage() {
  const actor = await requirePage("users:manage");
  const db = await getDb();
  const [users, team] = await Promise.all([listUsers(db, actor), listStaff(db)]);
  const form = (user?: (typeof users)[number]) => (
    <ActionForm action={saveUser.bind(null, user?.id ?? null)} submitLabel={user ? "Guardar usuario" : "Crear usuario"} resetOnSuccess={!user} className="max-w-xl">
      <Field label="Nombre"><TextInput name="name" required maxLength={80} defaultValue={user?.name} /></Field>
      <Field label="Email"><TextInput name="email" type="email" required autoComplete="off" defaultValue={user?.email} /></Field>
      <Field label="Rol"><Select name="role" defaultValue={user?.role ?? "reception"}>{Object.entries(ROLES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</Select></Field>
      <Field label="Profesional" hint="Obligatorio para el rol Profesional: indica qué agenda ve."><Select name="staffId" defaultValue={user?.staffId ?? ""}><option value="">Ninguno</option>{team.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>
      <Field label={user ? "Contraseña nueva (opcional)" : "Contraseña"} hint={user ? "Si la cambias, se cierra su sesión en todos los dispositivos." : "Mínimo 12 caracteres."}><TextInput name="password" type="password" minLength={12} autoComplete="new-password" required={!user} /></Field>
      <Check name="active" label="Puede entrar en el panel" defaultChecked={user?.active ?? true} />
    </ActionForm>
  );
  return (
    <>
      <PageTitle>Usuarios</PageTitle>
      <div className="space-y-5">
        <Card>
          <ul className="divide-y">
            {users.map((u) => (
              <li key={u.id}><details><summary className="cursor-pointer py-3"><span className="font-medium">{u.name}</span>, {u.email}{!u.active && " (sin acceso)"}<span className="block text-sm text-muted-foreground">{ROLES[u.role]}{u.staffName && ` (${u.staffName})`}</span></summary><div className="pb-5">{form(u)}</div></details></li>
            ))}
          </ul>
        </Card>
        <Card title="Nuevo usuario">{form()}</Card>
      </div>
    </>
  );
}

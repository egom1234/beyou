"use client";

import { useActionState } from "react";
import { login } from "./actions";

const field = "mt-1 block w-full rounded border border-stone-500 bg-white px-3 py-3 text-base";

export function LoginForm() {
  const [state, action, pending] = useActionState(login, { error: null });
  return (
    <form action={action} className="mt-8 space-y-5">
      <label className="block text-sm font-medium">
        Email
        <input className={field} name="email" type="email" autoComplete="username" required />
      </label>
      <label className="block text-sm font-medium">
        Contraseña
        <input className={field} name="password" type="password" autoComplete="current-password" required />
      </label>
      {state.error && <p id="login-error" role="alert" className="text-sm text-red-800">{state.error}</p>}
      <button disabled={pending} className="w-full rounded bg-stone-950 px-4 py-3 font-medium text-white disabled:opacity-60">
        {pending ? "Entrando…" : "Entrar"}
      </button>
    </form>
  );
}

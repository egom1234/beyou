"use client";

import Link from "next/link";
import Script from "next/script";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { ContactErrors, ContactInput } from "@/lib/booking/contact";

export type ContactDraft = Omit<ContactInput, "privacy"> & { privacy: boolean };
export const EMPTY_CONTACT: ContactDraft = { name: "", phone: "", email: "", notes: "", privacy: false, marketing: false };
export type ContactSubmit = { contact: ContactInput; website: string; turnstile: string };

type Props = {
  value: ContactDraft;
  onChange: (value: ContactDraft) => void;
  onSubmit: (data: ContactSubmit) => void;
  errors: ContactErrors;
  pending: boolean;
  submitLabel: string;
  turnstileSiteKey: string | null;
  children?: ReactNode;
};

export function ContactForm({ value, onChange, onSubmit, errors, pending, submitLabel, turnstileSiteKey, children }: Props) {
  const set = <K extends keyof ContactDraft>(key: K, next: ContactDraft[K]) => onChange({ ...value, [key]: next });
  const field = (key: "name" | "phone" | "email" | "notes") => ({
    id: key, name: key, value: value[key], "aria-invalid": Boolean(errors[key]), "aria-describedby": errors[key] ? `${key}-error` : undefined,
    onChange: (event: { target: { value: string } }) => set(key, event.target.value),
  });
  const error = (key: keyof ContactInput) =>
    errors[key] && <p id={`${key}-error`} className="mt-1.5 text-sm text-destructive">{errors[key]}</p>;

  return (
    <form
      noValidate className="space-y-5"
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        onSubmit({
          contact: value as ContactInput, // the server validates it and reports each field
          website: String(data.get("website") ?? ""), turnstile: String(data.get("cf-turnstile-response") ?? ""),
        });
      }}
    >
      {children}
      <div>
        <label htmlFor="name" className="font-medium">Nombre</label>
        <Input {...field("name")} autoComplete="name" required className="mt-1.5 h-12 bg-card md:text-base" />
        {error("name")}
      </div>
      <div>
        <label htmlFor="phone" className="font-medium">Teléfono</label>
        <Input {...field("phone")} type="tel" autoComplete="tel" required className="mt-1.5 h-12 bg-card md:text-base" />
        {error("phone")}
      </div>
      <div>
        <label htmlFor="email" className="font-medium">Email</label>
        <Input {...field("email")} type="email" autoComplete="email" required className="mt-1.5 h-12 bg-card md:text-base" />
        {error("email")}
      </div>
      <div>
        <label htmlFor="notes" className="font-medium">Notas (opcional)</label>
        <Textarea {...field("notes")} maxLength={500} rows={3} className="mt-1.5 bg-card md:text-base" />
        {error("notes")}
      </div>
      <div aria-hidden className="absolute -left-[9999px]">
        <label>No rellenes este campo<input name="website" tabIndex={-1} autoComplete="off" /></label>
      </div>
      <div>
        <label className="flex gap-3 py-1">
          <input type="checkbox" checked={value.privacy} onChange={(e) => set("privacy", e.target.checked)} required aria-invalid={Boolean(errors.privacy)} aria-describedby={errors.privacy ? "privacy-error" : undefined} className="mt-0.5 size-5 shrink-0 accent-primary" />
          <span>He leído y acepto la <Link href="/privacidad" target="_blank" className="underline underline-offset-4">política de privacidad</Link>.</span>
        </label>
        {error("privacy")}
        <label className="mt-2 flex gap-3 py-1">
          <input type="checkbox" checked={value.marketing} onChange={(e) => set("marketing", e.target.checked)} className="mt-0.5 size-5 shrink-0 accent-primary" />
          <span>Quiero recibir novedades y promociones (opcional).</span>
        </label>
      </div>
      {turnstileSiteKey && (
        <>
          <Script src="https://challenges.cloudflare.com/turnstile/v0/api.js" strategy="afterInteractive" />
          <div className="cf-turnstile" data-sitekey={turnstileSiteKey} data-language="es" />
        </>
      )}
      <Button type="submit" size="touch" disabled={pending} className="w-full sm:w-auto">{pending ? "Enviando…" : submitLabel}</Button>
    </form>
  );
}

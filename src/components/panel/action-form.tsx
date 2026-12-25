"use client";

import { useRouter } from "next/navigation";
import { type ReactNode, useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { type ActionResult, CONNECTION_ERROR } from "@/lib/panel/result";
import { cn } from "@/lib/utils";

type Props = {
  action: (form: FormData) => Promise<ActionResult>;
  children: ReactNode;
  submitLabel: string;
  className?: string;
  /** Empties the form after saving, for "add another" forms. */
  resetOnSuccess?: boolean;
  variant?: "default" | "outline";
};

export function Feedback({ result }: { result: ActionResult | null }) {
  if (!result) return null;
  if (!result.ok) return <p role="alert" className="border-l-4 border-destructive bg-background px-4 py-3">{result.error}</p>;
  return <p role="status" className="border-l-4 border-accent bg-background px-4 py-3">{result.message ?? "Guardado."}</p>;
}

/** Keeps what was typed when saving fails, unlike a plain form action. */
export function ActionForm({ action, children, submitLabel, className, resetOnSuccess, variant = "default" }: Props) {
  const router = useRouter();
  const [result, setResult] = useState<ActionResult | null>(null);
  const [pending, startTransition] = useTransition();
  return (
    <form
      className={cn("space-y-4", className)}
      onSubmit={(event) => {
        event.preventDefault();
        const form = event.currentTarget;
        const data = new FormData(form);
        setResult(null);
        startTransition(async () => {
          const next = await action(data).catch((): ActionResult => ({ ok: false, error: CONNECTION_ERROR }));
          setResult(next);
          if (next.ok && resetOnSuccess) form.reset();
          if (next.ok && next.redirect) router.push(next.redirect);
        });
      }}
    >
      {children}
      <Feedback result={result} />
      <Button size="touch" className="h-11 px-5" variant={variant} disabled={pending}>{pending ? "Guardando…" : submitLabel}</Button>
    </form>
  );
}

type ButtonProps = {
  action: () => Promise<ActionResult>;
  children: ReactNode;
  /** Asks this before running. Use it for anything that cannot be undone. */
  confirm?: string;
  confirmLabel?: string;
  variant?: "default" | "outline" | "ghost";
  className?: string;
  "aria-label"?: string;
  disabled?: boolean;
};

export function ActionButton({ action, children, confirm, confirmLabel = "Sí, continuar", variant = "outline", className, disabled, "aria-label": label }: ButtonProps) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState<ActionResult | null>(null);
  const [pending, startTransition] = useTransition();
  const run = () => startTransition(async () => {
    const result = await action().catch((): ActionResult => ({ ok: false, error: CONNECTION_ERROR }));
    dialog.current?.close();
    setError(result.ok ? null : result);
    if (result.ok && result.redirect) router.push(result.redirect);
  });
  return (
    <>
      <Button type="button" variant={variant} className={cn("h-11 px-4 text-base", className)} aria-label={label} disabled={disabled || pending} onClick={() => (confirm ? dialog.current?.showModal() : run())}>
        {children}
      </Button>
      {error && <Feedback result={error} />}
      {confirm && (
        <dialog ref={dialog} aria-label="Confirmar" className="m-auto w-[min(28rem,calc(100vw-2rem))] rounded border bg-card p-6 text-foreground backdrop:bg-black/50">
          <p className="text-lg">{confirm}</p>
          <div className="mt-6 flex flex-wrap justify-end gap-3">
            <Button type="button" variant="outline" className="h-11 px-4 text-base" onClick={() => dialog.current?.close()}>Volver</Button>
            <Button type="button" className="h-11 px-4 text-base" disabled={pending} onClick={run}>{confirmLabel}</Button>
          </div>
        </dialog>
      )}
    </>
  );
}

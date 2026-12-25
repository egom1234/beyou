import type { ComponentProps, ReactNode } from "react";
import { type Status, STATUS_NAMES } from "@/lib/panel/status";
import { cn } from "@/lib/utils";

const control = "h-11 w-full min-w-0 rounded border border-input bg-card px-3 text-base font-normal disabled:opacity-60";

export function PageTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-3xl sm:text-4xl">{children}</h1>
      {action}
    </div>
  );
}
export function Card({ title, children, className }: { title?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn("rounded border bg-card p-4 sm:p-5", className)}>
      {title && <h2 className="mb-4 text-2xl">{title}</h2>}
      {children}
    </section>
  );
}
export function Field({ label, hint, children, className }: { label: string; hint?: string; children: ReactNode; className?: string }) {
  return (
    <label className={cn("block text-sm font-medium", className)}>
      {label}
      <span className="mt-1.5 block">{children}</span>
      {hint && <span className="mt-1 block font-normal text-muted-foreground">{hint}</span>}
    </label>
  );
}
export const TextInput = ({ className, ...props }: ComponentProps<"input">) => <input className={cn(control, className)} {...props} />;
export const Select = ({ className, ...props }: ComponentProps<"select">) => <select className={cn(control, className)} {...props} />;
export const TextArea = ({ className, ...props }: ComponentProps<"textarea">) => <textarea rows={3} className={cn(control, "h-auto py-2", className)} {...props} />;
export function Check({ label, hint, ...props }: ComponentProps<"input"> & { label: ReactNode; hint?: string }) {
  return (
    <label className="flex gap-3 py-1.5">
      <input type="checkbox" className="mt-0.5 size-5 shrink-0 accent-primary" {...props} />
      <span>{label}{hint && <span className="block text-sm text-muted-foreground">{hint}</span>}</span>
    </label>
  );
}

const STATUS_STYLES: Record<Status, string> = {
  pending: "border-[#8a5a00] text-[#7a4f00]", confirmed: "border-accent text-accent", in_progress: "border-primary bg-primary text-primary-foreground",
  completed: "border-border bg-secondary", cancelled: "border-border text-muted-foreground line-through", no_show: "border-destructive text-destructive",
};
export function StatusBadge({ status }: { status: Status }) {
  return <span className={cn("inline-block rounded border px-2 py-0.5 text-sm whitespace-nowrap", STATUS_STYLES[status])}>{STATUS_NAMES[status]}</span>;
}
export const Empty = ({ children }: { children: ReactNode }) => <p className="py-4 text-muted-foreground">{children}</p>;
export const Provisional = () => <span className="rounded border border-[#8a5a00] px-2 py-0.5 text-sm text-[#7a4f00]">Provisional</span>;

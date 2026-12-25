import type { Metadata } from "next";
import { Card, Empty, Field, PageTitle, TextInput } from "@/components/panel/ui";
import { Button } from "@/components/ui/button";
import { getDb } from "@/db/client";
import { requirePage } from "@/lib/auth/actor";
import { formatDay, formatDuration, formatPrice } from "@/lib/booking/format";
import { localDate } from "@/lib/booking/time";
import { PanelError } from "@/lib/panel/core";
import { queryDate } from "@/lib/panel/query";
import { getReport } from "@/lib/panel/reports";
import { listStaff } from "@/lib/panel/team";

export const metadata: Metadata = { title: "Informes" };
const percent = (part: number, whole: number) => (whole ? `${Math.round((part / whole) * 100)} %` : "sin datos");

export default async function ReportsPage({ searchParams }: PageProps<"/admin/informes">) {
  const actor = await requirePage("reports:view");
  const query = await searchParams;
  const today = localDate(new Date().getTime());
  const from = queryDate(query, "desde", `${today.slice(0, 7)}-01`), to = queryDate(query, "hasta", today);
  const db = await getDb();
  const team = await listStaff(db);
  let report: Awaited<ReturnType<typeof getReport>> | null = null, problem = "";
  try {
    report = await getReport(db, actor, from, to);
  } catch (error) {
    if (!(error instanceof PanelError)) throw error;
    problem = error.message;
  }
  const cell = "py-2.5 pr-4 text-left align-top font-normal last:pr-0 last:text-right";
  return (
    <>
      <PageTitle>Informes</PageTitle>
      <form className="mb-5 grid max-w-xl grid-cols-2 items-end gap-3 sm:grid-cols-3">
        <Field label="Desde"><TextInput type="date" name="desde" defaultValue={from} required /></Field>
        <Field label="Hasta"><TextInput type="date" name="hasta" defaultValue={to} required /></Field>
        <Button variant="outline" className="h-11 px-4 text-base">Ver periodo</Button>
      </form>
      {problem && <p role="alert" className="border-l-4 border-destructive bg-card p-4">{problem}</p>}
      {report && (
        <>
          <p className="mb-4">Del {formatDay(from)} al {formatDay(to)}</p>
          <dl className="mb-5 grid grid-cols-2 rounded border bg-card lg:grid-cols-4">
            {[
              ["Ingresos", formatPrice(report.incomeCents), `${report.completed} citas completadas`],
              ["Por cobrar", formatPrice(report.expectedCents), "Citas sin completar"],
              ["Cancelaciones", String(report.cancelled), percent(report.cancelled, report.total)],
              ["Ausencias", String(report.noShows), percent(report.noShows, report.total)],
            ].map(([label, value, note]) => <div key={label} className="p-4"><dt className="text-sm text-muted-foreground">{label}</dt><dd className="text-3xl">{value}</dd><dd className="text-sm text-muted-foreground">{note}</dd></div>)}
          </dl>
          <div className="grid items-start gap-5 xl:grid-cols-2">
            <Card title="Equipo">
              <table className="w-full">
                <thead className="text-sm text-muted-foreground"><tr><th className={cell}>Profesional</th><th className={cell}>Ocupación</th><th className={cell}>Ingresos</th></tr></thead>
                <tbody className="divide-y">
                  {team.filter((s) => s.active || report.byStaff.some((b) => b.staffId === s.id)).map((s) => {
                    const o = report.occupancy.find((x) => x.staffId === s.id);
                    return <tr key={s.id}><th scope="row" className={cell}>{s.name}</th><td className={cell}>{o ? percent(o.busyMin, o.availableMin) : "sin datos"}{o && o.busyMin > 0 && <span className="block text-sm text-muted-foreground">{formatDuration(Math.round(o.busyMin))} de {formatDuration(Math.round(o.availableMin)) || "0 h"}</span>}</td><td className={cell}>{formatPrice(report.byStaff.find((b) => b.staffId === s.id)?.cents ?? 0)}</td></tr>;
                  })}
                </tbody>
              </table>
              <p className="mt-3 text-sm text-muted-foreground">La ocupación compara el tiempo reservado con los turnos actuales, sin descansos ni cierres.</p>
            </Card>
            <Card title="Servicios más pedidos">
              {report.topServices.length ? (
                <table className="w-full">
                  <thead className="text-sm text-muted-foreground"><tr><th className={cell}>Servicio</th><th className={cell}>Veces</th></tr></thead>
                  <tbody className="divide-y">{report.topServices.map((s) => <tr key={s.name}><th scope="row" className={cell}>{s.name}</th><td className={cell}>{s.n}</td></tr>)}</tbody>
                </table>
              ) : <Empty>No hay citas en este periodo.</Empty>}
            </Card>
          </div>
        </>
      )}
    </>
  );
}

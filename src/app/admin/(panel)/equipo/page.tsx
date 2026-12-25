import type { Metadata } from "next";
import Link from "next/link";
import { Card, PageTitle, Provisional } from "@/components/panel/ui";
import { Button } from "@/components/ui/button";
import { getDb } from "@/db/client";
import { requirePage } from "@/lib/auth/actor";
import { listStaff } from "@/lib/panel/team";

export const metadata: Metadata = { title: "Equipo" };

export default async function TeamPage() {
  await requirePage("team:manage");
  const team = await listStaff(await getDb());
  return (
    <>
      <PageTitle action={<Button asChild size="touch" className="h-11 px-5"><Link href="/admin/equipo/nuevo">Añadir profesional</Link></Button>}>Equipo</PageTitle>
      <Card>
        <ul className="divide-y">
          {team.map((s) => (
            <li key={s.id}>
              <Link href={`/admin/equipo/${s.id}`} className="flex items-center gap-3 py-3 hover:underline">
                <span aria-hidden className="size-4 rounded-full" style={{ backgroundColor: s.color }} />
                <span className="font-medium">{s.name}</span>{s.provisional && <Provisional />}
                <span className="ml-auto text-sm text-muted-foreground">{!s.active ? "Inactivo" : s.onlineBookable ? "Acepta reservas online" : "Solo desde el panel"}</span>
              </Link>
            </li>
          ))}
        </ul>
      </Card>
    </>
  );
}

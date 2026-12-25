import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm } from "@/components/panel/action-form";
import { Pagination } from "@/components/panel/pagination";
import { Card, Empty, Field, PageTitle, TextInput } from "@/components/panel/ui";
import { Button } from "@/components/ui/button";
import { getDb } from "@/db/client";
import { requirePage } from "@/lib/auth/actor";
import { searchCustomers } from "@/lib/panel/customers";
import { queryPage, queryText } from "@/lib/panel/query";
import { saveCustomer } from "../config-actions";

export const metadata: Metadata = { title: "Clientes" };
const PAGE = 50;

export default async function CustomersPage({ searchParams }: PageProps<"/admin/clientes">) {
  const actor = await requirePage("customers:manage");
  const query = await searchParams;
  const q = queryText(query, "q").trim(), page = queryPage(query);
  const { rows, total } = await searchCustomers(await getDb(), actor, q, PAGE, (page - 1) * PAGE);
  return (
    <>
      <PageTitle action={<Button asChild variant="outline" className="h-11 px-4 text-base"><a href="/admin/clientes/exportar" download>Exportar CSV</a></Button>}>Clientes</PageTitle>
      <form className="mb-5 flex max-w-xl gap-2">
        <TextInput type="search" name="q" defaultValue={q} aria-label="Buscar cliente" placeholder="Nombre, teléfono o email" />
        <Button variant="outline" className="h-11 px-4 text-base">Buscar</Button>
      </form>
      <Card>
        <p className="text-sm text-muted-foreground">{total === 1 ? "1 cliente" : `${total} clientes`}</p>
        {rows.length ? (
          <ul className="divide-y">
            {rows.map((c) => (
              <li key={c.id}><Link href={`/admin/clientes/${c.id}`} className="block py-3 hover:bg-secondary"><span className="font-medium">{c.name}</span><span className="block text-sm text-muted-foreground">{[c.phone, c.email].filter(Boolean).join(", ") || "Sin datos de contacto"}</span></Link></li>
            ))}
          </ul>
        ) : <Empty>{q ? "Nadie coincide con esa búsqueda." : "Todavía no hay clientes. Aparecerán con la primera reserva."}</Empty>}
        <Pagination path="/admin/clientes" query={{ q }} page={page} pages={Math.ceil(total / PAGE)} />
      </Card>
      <details className="mt-5">
        <summary className="cursor-pointer py-3 underline underline-offset-4">Añadir un cliente</summary>
        <Card>
          <ActionForm action={saveCustomer.bind(null, null)} submitLabel="Añadir cliente" className="max-w-xl">
            <Field label="Nombre"><TextInput name="name" required /></Field>
            <Field label="Teléfono"><TextInput name="phone" type="tel" /></Field>
            <Field label="Email"><TextInput name="email" type="email" /></Field>
          </ActionForm>
        </Card>
      </details>
    </>
  );
}

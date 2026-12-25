import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Card, PageTitle } from "@/components/panel/ui";
import { getEnv } from "@/db/client";
import { requirePage } from "@/lib/auth/actor";
import { readOutbox } from "@/lib/panel/emails";

export const metadata: Metadata = { title: "Email guardado" };

export default async function StoredEmailPage({ params }: PageProps<"/admin/ajustes/emails/[id]">) {
  const actor = await requirePage("settings:manage");
  const message = await readOutbox((await getEnv()).IMAGES_BUCKET, actor, (await params).id);
  if (!message) notFound();
  return (
    <div className="max-w-3xl">
      <PageTitle>{message.subject}</PageTitle>
      <p className="mb-4">Para {message.to}. No se ha enviado.</p>
      <iframe title="Contenido del email" sandbox="" srcDoc={message.html} className="mb-5 h-[40rem] w-full rounded border bg-card" />
      <Card title="Versión en texto"><p className="break-words whitespace-pre-wrap">{message.text}</p></Card>
      {message.attachments?.map((a) => <p key={a.filename} className="mt-4">Adjunto: <a className="underline underline-offset-4" download={a.filename} href={`data:text/calendar;charset=utf-8,${encodeURIComponent(a.content)}`}>{a.filename}</a></p>)}
    </div>
  );
}
